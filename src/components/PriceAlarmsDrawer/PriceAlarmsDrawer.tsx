import { useEffect, useMemo, useState, type FormEvent, type ReactElement } from "react";
import {
  BellFilled,
  BellOutlined,
  CheckOutlined,
  DeleteOutlined,
  EditOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { Alert } from "../Alert/Alert";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import { Card, CardBody } from "../Card/Card";
import { Checkbox } from "../Checkbox/Checkbox";
import { Drawer } from "../Drawer/Drawer";
import { Fieldset } from "../Fieldset/Fieldset";
import { Input } from "../Input/Input";
import { Label } from "../Label/Label";
import { loadListItems, type ItemRecord } from "../../lib/webData";
import {
  findMatchingAlarmForItem,
  formatCurrencyBrl,
  getEffectiveListItemUnitPrice,
  getNativeNotificationPermission,
  isPriceBelowTarget,
  normalizeAlarmName,
  requestNativeNotificationPermission,
  type PriceAlarm,
  type PriceAlarmSourceType,
} from "../../services/priceAlarmService";
import { useAuthStore } from "../../stores/authStore";
import { useGroupStore } from "../../stores/groupStore";
import { usePriceAlarmStore, type DraftAlarmContext } from "../../stores/priceAlarmStore";
import { useStockStore } from "../../stores/stockStore";

const SOURCE_LABELS: Record<PriceAlarmSourceType, string> = {
  list: "Lista",
  stock: "Estoque",
  custom: "Personalizado",
};

/**
 * Central de Alarmes de Preço para visualização, adição, edição, exclusão e
 * disparo de verificações manuais e notificações nativas.
 */
export const PriceAlarmsDrawer = (): ReactElement => {
  const groupId = useGroupStore((state) => state.groupId);
  const listId = useGroupStore((state) => state.listId);
  const userId = useAuthStore((state) => state.userId);
  const stockItems = useStockStore((state) => state.items);

  const drawerOpen = usePriceAlarmStore((state) => state.drawerOpen);
  const closeDrawer = usePriceAlarmStore((state) => state.closeDrawer);
  const draftContext = usePriceAlarmStore((state) => state.draftContext);
  const clearDraftContext = usePriceAlarmStore((state) => state.clearDraftContext);
  const alarms = usePriceAlarmStore((state) => state.alarms);
  const notifications = usePriceAlarmStore((state) => state.notifications);
  const checking = usePriceAlarmStore((state) => state.checking);
  const lastCheckedAt = usePriceAlarmStore((state) => state.lastCheckedAt);
  const tendaCep = usePriceAlarmStore((state) => state.tendaCep);
  const includeTendaCheck = usePriceAlarmStore((state) => state.includeTendaCheck);
  const setTendaCep = usePriceAlarmStore((state) => state.setTendaCep);
  const setIncludeTendaCheck = usePriceAlarmStore((state) => state.setIncludeTendaCheck);
  const upsertAlarm = usePriceAlarmStore((state) => state.upsertAlarm);
  const toggleAlarmActive = usePriceAlarmStore((state) => state.toggleAlarmActive);
  const deleteAlarm = usePriceAlarmStore((state) => state.deleteAlarm);
  const markNotificationRead = usePriceAlarmStore((state) => state.markNotificationRead);
  const markAllNotificationsRead = usePriceAlarmStore((state) => state.markAllNotificationsRead);
  const clearNotifications = usePriceAlarmStore((state) => state.clearNotifications);
  const checkAlarms = usePriceAlarmStore((state) => state.checkAlarms);

  const [listItems, setListItems] = useState<ItemRecord[]>([]);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<PriceAlarmSourceType>("custom");
  const [sourceItemId, setSourceItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState<string>("");
  const [targetPriceDraft, setTargetPriceDraft] = useState<string>("");
  const [selectedQuickOption, setSelectedQuickOption] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >(getNativeNotificationPermission);

  const clearLocalFormFields = (): void => {
    setEditingAlarmId(null);
    setSourceType("custom");
    setSourceItemId(null);
    setItemName("");
    setTargetPriceDraft("");
    setSelectedQuickOption("");
    setFormError(null);
  };

  const [prevDrawerOpen, setPrevDrawerOpen] = useState<boolean>(drawerOpen);
  if (drawerOpen !== prevDrawerOpen) {
    setPrevDrawerOpen(drawerOpen);
    if (!drawerOpen) {
      clearLocalFormFields();
      setFormFeedback(null);
    }
  }

  const [prevDraftContext, setPrevDraftContext] = useState<DraftAlarmContext | null>(null);
  if (draftContext !== prevDraftContext) {
    setPrevDraftContext(draftContext);
    if (draftContext) {
      const existing =
        draftContext.sourceType !== "custom"
          ? findMatchingAlarmForItem(alarms, {
              groupId,
              sourceType: draftContext.sourceType,
              sourceItemId: draftContext.sourceItemId,
              itemName: draftContext.itemName,
            })
          : (alarms.find(
              (alarm) =>
                alarm.groupId === groupId &&
                normalizeAlarmName(alarm.itemName) === normalizeAlarmName(draftContext.itemName),
            ) ?? null);

      setEditingAlarmId(existing?.id ?? null);
      setSourceType(draftContext.sourceType);
      setSourceItemId(draftContext.sourceItemId ?? null);
      setItemName(draftContext.itemName);
      setTargetPriceDraft(
        existing
          ? existing.targetPrice.toFixed(2).replace(".", ",")
          : draftContext.currentPrice && draftContext.currentPrice > 0
            ? draftContext.currentPrice.toFixed(2).replace(".", ",")
            : "",
      );
      setSelectedQuickOption(
        draftContext.sourceItemId ? `${draftContext.sourceType}::${draftContext.sourceItemId}` : "",
      );
      setFormError(null);
      setFormFeedback(null);
    } else {
      clearLocalFormFields();
    }
  }

  useEffect(() => {
    if (!drawerOpen || !listId) return;

    let active = true;
    void loadListItems(listId)
      .then((items) => {
        if (active) {
          setListItems(items);
        }
      })
      .catch(() => {
        if (active) {
          setListItems([]);
        }
      });

    return () => {
      active = false;
    };
  }, [drawerOpen, listId]);

  const groupAlarms = useMemo(
    () => (groupId ? alarms.filter((alarm) => alarm.groupId === groupId) : []),
    [alarms, groupId],
  );

  const groupNotifications = useMemo(
    () => (groupId ? notifications.filter((n) => n.groupId === groupId) : []),
    [groupId, notifications],
  );

  const unreadNotificationsCount = useMemo(
    () => groupNotifications.filter((n) => !n.read).length,
    [groupNotifications],
  );

  const activeAlarmsCount = useMemo(
    () => groupAlarms.filter((alarm) => alarm.active).length,
    [groupAlarms],
  );

  const resetForm = (): void => {
    clearLocalFormFields();
    clearDraftContext();
  };

  const handleCloseDrawer = (): void => {
    resetForm();
    setFormFeedback(null);
    closeDrawer();
  };

  const handleSelectQuickItem = (value: string): void => {
    setSelectedQuickOption(value);
    setFormError(null);
    if (!value) {
      setSourceType("custom");
      setSourceItemId(null);
      return;
    }

    const [selectedType, selectedId] = value.split("::");
    if (selectedType === "list") {
      const found = listItems.find((i) => i.id === selectedId);
      if (found) {
        setSourceType("list");
        setSourceItemId(found.id);
        setItemName(found.nome);
        const unitPrice = getEffectiveListItemUnitPrice(found);
        if (unitPrice !== null && !targetPriceDraft) {
          setTargetPriceDraft(unitPrice.toFixed(2).replace(".", ","));
        }
      }
    } else if (selectedType === "stock") {
      const found = stockItems.find((s) => s.id === selectedId);
      if (found) {
        setSourceType("stock");
        setSourceItemId(found.id);
        setItemName(found.nome);
      }
    }
  };

  const handleSubmitAlarm = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);
    setFormFeedback(null);

    if (!groupId) {
      setFormError("Selecione um grupo antes de criar um alarme.");
      return;
    }

    const trimmedName = itemName.trim();
    const parsedTarget = Number.parseFloat(targetPriceDraft.replace(",", "."));

    if (!trimmedName) {
      setFormError("Informe o nome do item monitorado.");
      return;
    }

    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      setFormError("Informe um limite de preço válido maior que zero.");
      return;
    }

    try {
      const saved = await upsertAlarm({
        id: editingAlarmId ?? undefined,
        groupId,
        createdBy: userId,
        sourceType,
        sourceItemId,
        itemName: trimmedName,
        targetPrice: parsedTarget,
        active: true,
      });

      const wasEditing = Boolean(editingAlarmId);
      resetForm();
      setFormFeedback(
        wasEditing
          ? `Alarme de "${saved.itemName}" atualizado para ${formatCurrencyBrl(saved.targetPrice)}.`
          : `Alarme criado para "${saved.itemName}" abaixo de ${formatCurrencyBrl(saved.targetPrice)}.`,
      );

      await checkAlarms({
        groupId,
        listItems,
        stockItems,
      });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Falha ao salvar alarme.");
    }
  };

  const handleStartEdit = (alarm: PriceAlarm): void => {
    setEditingAlarmId(alarm.id);
    setSourceType(alarm.sourceType);
    setSourceItemId(alarm.sourceItemId);
    setItemName(alarm.itemName);
    setTargetPriceDraft(alarm.targetPrice.toFixed(2).replace(".", ","));
    setSelectedQuickOption(
      alarm.sourceItemId ? `${alarm.sourceType}::${alarm.sourceItemId}` : "",
    );
    setFormError(null);
    setFormFeedback(null);
  };

  const handleManualCheck = async (): Promise<void> => {
    if (!groupId) return;
    setFormError(null);
    setFormFeedback(null);

    const freshListItems = listId ? await loadListItems(listId).catch(() => listItems) : listItems;
    setListItems(freshListItems);

    const triggered = await checkAlarms({
      groupId,
      listItems: freshListItems,
      stockItems,
      forceMarketCheck: true,
    });

    if (triggered.length > 0) {
      setFormFeedback(`${triggered.length} alerta(s) de preço disparado(s)!`);
    } else {
      setFormFeedback("Verificação concluída. Nenhum novo item abaixo do limite.");
    }
  };

  const handleRequestNativePermission = async (): Promise<void> => {
    const result = await requestNativeNotificationPermission();
    setNotificationPermission(result);
  };

  return (
    <Drawer
      open={drawerOpen}
      onClose={handleCloseDrawer}
      title="Central de Alarmes de Preço"
      subtitle="Avise quando um item da lista ou estoque cair abaixo do limite"
      width="w-full max-w-md sm:max-w-lg"
      testId="price-alarms-drawer"
    >
      <div className="space-y-4 text-sm">
        {/* Resumo e Ação de Verificação */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-base-300 bg-base-200/50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" size="sm" data-testid="price-alarms-active-count">
              {activeAlarmsCount} {activeAlarmsCount === 1 ? "ativo" : "ativos"}
            </Badge>
            {unreadNotificationsCount > 0 && (
              <Badge variant="success" size="sm" data-testid="price-alarms-unread-count">
                {unreadNotificationsCount} {unreadNotificationsCount === 1 ? "disparo" : "disparos"}
              </Badge>
            )}
            {lastCheckedAt && (
              <span className="text-[11px] text-base-content/60">
                Última checagem: {new Date(lastCheckedAt).toLocaleTimeString("pt-BR")}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleManualCheck()}
            disabled={checking || !groupId || activeAlarmsCount === 0}
            data-testid="price-alarms-check-now"
          >
            <ReloadOutlined spin={checking} />
            <span>{checking ? "Verificando..." : "Verificar agora"}</span>
          </Button>
        </div>

        {/* Configurações de Notificação Nativa e Mercado */}
        <div className="rounded-lg border border-base-300 bg-base-100 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-base-content/80">
              Notificações do navegador
            </span>
            {notificationPermission === "granted" ? (
              <Badge variant="success" size="sm" data-testid="native-notifications-granted">
                Permitidas
              </Badge>
            ) : notificationPermission === "denied" ? (
              <Badge variant="warning" size="sm" data-testid="native-notifications-denied">
                Bloqueadas no navegador
              </Badge>
            ) : notificationPermission === "unsupported" ? (
              <Badge variant="default" size="sm">
                Não suportado
              </Badge>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="btn-xs border border-base-300"
                onClick={() => void handleRequestNativePermission()}
                data-testid="enable-native-notifications-button"
              >
                <BellOutlined />
                <span>Ativar notificações nativas</span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-base-200">
            <Checkbox
              checked={includeTendaCheck}
              onChange={(event) => setIncludeTendaCheck(event.target.checked)}
              label="Consultar Tenda Atacado na verificação"
              data-testid="price-alarm-tenda-toggle"
            />
            {includeTendaCheck && (
              <div className="w-full sm:w-auto flex flex-col gap-1">
                <label
                  htmlFor="price-alarm-tenda-cep-input"
                  className="text-xs font-medium text-base-content/80"
                >
                  CEP da loja Tenda
                </label>
                <input
                  id="price-alarm-tenda-cep-input"
                  type="text"
                  inputMode="numeric"
                  value={tendaCep}
                  onChange={(event) => setTendaCep(event.target.value)}
                  placeholder="Ex: 01310-100"
                  aria-label="CEP para consulta no Tenda"
                  data-testid="price-alarm-tenda-cep"
                  className="input input-sm input-bordered w-36 min-h-11 sm:min-h-8 tabular-nums"
                />
              </div>
            )}
          </div>
        </div>

        {/* Alertas Disparados */}
        {groupNotifications.length > 0 && (
          <Fieldset legend="Notificações de Preço">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs text-base-content/70">
                {groupNotifications.length}{" "}
                {groupNotifications.length === 1 ? "notificação" : "notificações"}
              </span>
              <div className="flex gap-1">
                {unreadNotificationsCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="btn-xs"
                    onClick={() => markAllNotificationsRead(groupId)}
                    data-testid="mark-all-notifications-read"
                  >
                    Marcar lidas
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="btn-xs text-error"
                  onClick={() => clearNotifications(groupId)}
                  data-testid="clear-notifications-button"
                >
                  Limpar
                </Button>
              </div>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto">
              {groupNotifications.map((notification) => (
                <Card
                  key={notification.id}
                  className={`shadow-none ${
                    notification.read
                      ? "border-base-300 bg-base-100"
                      : "border-success/60 bg-success/10"
                  }`}
                  testId={`price-alarm-notification-${notification.id}`}
                >
                  <CardBody className="p-2.5 flex flex-row items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm truncate">
                          {notification.itemName}
                        </span>
                        {!notification.read && (
                          <Badge variant="success" size="sm">
                            Novo
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-base-content/90">
                        Preço atual:{" "}
                        <strong className="text-success">
                          {formatCurrencyBrl(notification.currentPrice)}
                        </strong>{" "}
                        · Limite configurado:{" "}
                        <strong>{formatCurrencyBrl(notification.targetPrice)}</strong>
                      </p>
                      <p className="text-[11px] text-base-content/60">
                        Fonte: {notification.source} ·{" "}
                        {new Date(notification.triggeredAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    {!notification.read && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="btn-xs shrink-0"
                        onClick={() => markNotificationRead(notification.id)}
                        aria-label={`Marcar alerta de ${notification.itemName} como lido`}
                        data-testid={`mark-notification-read-${notification.id}`}
                      >
                        <CheckOutlined />
                      </Button>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          </Fieldset>
        )}

        {/* Formulário de Adição / Edição */}
        <Fieldset legend={editingAlarmId ? "Editar Alarme" : "Novo Alarme de Preço"}>
          <form className="space-y-3" onSubmit={(event) => void handleSubmitAlarm(event)}>
            {formError && <Alert type="error">{formError}</Alert>}
            {formFeedback && <Alert type="success">{formFeedback}</Alert>}

            {(listItems.length > 0 || stockItems.length > 0) && (
              <div>
                <Label htmlFor="price-alarm-item-select">Escolher item da lista ou estoque</Label>
                <select
                  id="price-alarm-item-select"
                  className="select select-bordered select-sm w-full"
                  value={selectedQuickOption}
                  onChange={(event) => handleSelectQuickItem(event.target.value)}
                  data-testid="price-alarm-item-select"
                >
                  <option value="">Selecionar item (ou digite abaixo)...</option>
                  {listItems.length > 0 && (
                    <optgroup label="Lista de Compras">
                      {listItems.map((item) => {
                        const unitPrice = getEffectiveListItemUnitPrice(item);
                        return (
                          <option key={`list-${item.id}`} value={`list::${item.id}`}>
                            {item.nome}
                            {unitPrice !== null ? ` (${formatCurrencyBrl(unitPrice)})` : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {stockItems.length > 0 && (
                    <optgroup label="Estoque">
                      {stockItems.map((item) => (
                        <option key={`stock-${item.id}`} value={`stock::${item.id}`}>
                          {item.nome} ({item.quantidade} {item.unidade})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="price-alarm-name-input">Nome do item</Label>
                <Input
                  id="price-alarm-name-input"
                  value={itemName}
                  onChange={(event) => setItemName(event.target.value)}
                  placeholder="Ex: Arroz Camil 5kg"
                  data-testid="price-alarm-name-input"
                  required
                />
              </div>
              <div>
                <Label htmlFor="price-alarm-target-input">Limite de preço (R$)</Label>
                <Input
                  id="price-alarm-target-input"
                  value={targetPriceDraft}
                  onChange={(event) => setTargetPriceDraft(event.target.value)}
                  placeholder="Ex: 22,50"
                  inputMode="decimal"
                  data-testid="price-alarm-target-input"
                  required
                />
              </div>
            </div>

            <div className="flex gap-2">
              {editingAlarmId && (
                <Button
                  type="button"
                  variant="ghost"
                  className="flex-1"
                  onClick={resetForm}
                  data-testid="price-alarm-cancel-edit"
                >
                  Cancelar edição
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                className="flex-1"
                data-testid="price-alarm-save-button"
              >
                {editingAlarmId ? "Atualizar alarme" : "Adicionar alarme"}
              </Button>
            </div>
          </form>
        </Fieldset>

        {/* Lista de Alarmes Configurados */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-base-content/60">
            Alarmes configurados ({groupAlarms.length})
          </h4>

          {groupAlarms.length === 0 ? (
            <div
              className="rounded-lg border border-dashed border-base-300 p-6 text-center text-xs text-base-content/60"
              data-testid="price-alarms-empty"
            >
              Nenhum alarme configurado ainda. Adicione um item da lista ou estoque acima ou clique
              no sino de qualquer item.
            </div>
          ) : (
            <div className="space-y-2">
              {groupAlarms.map((alarm) => {
                const triggered =
                  alarm.active && isPriceBelowTarget(alarm.lastCheckedPrice, alarm.targetPrice);

                return (
                  <Card
                    key={alarm.id}
                    className={`shadow-none ${
                      triggered
                        ? "border-success/60 bg-success/5"
                        : alarm.active
                          ? "border-base-300"
                          : "border-base-300 opacity-65"
                    }`}
                    testId={`price-alarm-card-${alarm.id}`}
                  >
                    <CardBody className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {triggered ? (
                              <BellFilled className="text-success shrink-0" />
                            ) : (
                              <BellOutlined className="text-primary shrink-0" />
                            )}
                            <span
                              className="font-semibold text-sm truncate min-w-0"
                              title={alarm.itemName}
                            >
                              {alarm.itemName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge variant="default" size="sm">
                              {SOURCE_LABELS[alarm.sourceType]}
                            </Badge>
                            {!alarm.active ? (
                              <Badge variant="default" size="sm">
                                Pausado
                              </Badge>
                            ) : triggered ? (
                              <Badge variant="success" size="sm">
                                Abaixo do limite
                              </Badge>
                            ) : (
                              <Badge variant="info" size="sm">
                                Monitorando
                              </Badge>
                            )}
                          </div>

                          <div className="text-xs text-base-content/80 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              Limite: <strong>{formatCurrencyBrl(alarm.targetPrice)}</strong>
                            </span>
                            {alarm.lastCheckedPrice !== null && (
                              <span>
                                Preço atual:{" "}
                                <strong className={triggered ? "text-success" : ""}>
                                  {formatCurrencyBrl(alarm.lastCheckedPrice)}
                                </strong>
                                {alarm.lastCheckedSource ? ` (${alarm.lastCheckedSource})` : ""}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="btn-xs h-8 w-8 p-0"
                            onClick={() => void toggleAlarmActive(alarm.id)}
                            aria-label={
                              alarm.active
                                ? `Pausar alarme de ${alarm.itemName}`
                                : `Reativar alarme de ${alarm.itemName}`
                            }
                            title={alarm.active ? "Pausar alarme" : "Reativar alarme"}
                            data-testid={`price-alarm-toggle-${alarm.id}`}
                          >
                            {alarm.active ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="btn-xs h-8 w-8 p-0"
                            onClick={() => handleStartEdit(alarm)}
                            aria-label={`Editar alarme de ${alarm.itemName}`}
                            title="Editar"
                            data-testid={`price-alarm-edit-${alarm.id}`}
                          >
                            <EditOutlined />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="btn-xs h-8 w-8 p-0 text-error hover:bg-error/10"
                            onClick={() => void deleteAlarm(alarm.id)}
                            aria-label={`Excluir alarme de ${alarm.itemName}`}
                            title="Excluir"
                            data-testid={`price-alarm-delete-${alarm.id}`}
                          >
                            <DeleteOutlined />
                          </Button>
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
};
