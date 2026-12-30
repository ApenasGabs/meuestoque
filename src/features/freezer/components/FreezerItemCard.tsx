import type { ReactElement } from "react";
import { memo, useState } from "react";
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FireOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { Badge } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import { Card, CardBody } from "../../../components/Card/Card";
import { SnowflakeIcon } from "../../../components/Icons/SnowflakeIcon";
import {
  DEFROST_METHOD_LABELS,
  formatDaysFrozenLabel,
  formatFreezerDateBr,
  FREEZER_CATEGORY_PRESETS,
  FREEZER_ORIGIN_LABELS,
  FREEZER_PACKAGING_LABELS,
  FREEZER_STATUS_LABELS,
  getCompartmentLabel,
  getFreezerExpiryAlert,
  getTotalAvailablePortions,
  type FreezerExpiryAlertOptions,
  type FreezerItem,
  type FreezerStatus,
} from "../../../domain/freezerRules";
import { useExpiryAlertStore } from "../../../stores/expiryAlertStore";

interface FreezerItemCardProps {
  item: FreezerItem;
  onStartDefrost: (item: FreezerItem) => void;
  onMarkReady: (item: FreezerItem) => void;
  onConsumePortion: (item: FreezerItem) => void;
  onSendToList: (item: FreezerItem) => void;
  onEdit: (item: FreezerItem) => void;
  onDiscard: (item: FreezerItem) => void;
  onDelete: (item: FreezerItem) => void;
  alertOptions?: FreezerExpiryAlertOptions;
}

const getStatusBadgeVariant = (
  status: FreezerStatus,
): "info" | "warning" | "success" | "default" | "error" => {
  switch (status) {
    case "congelado":
      return "info";
    case "descongelando":
      return "warning";
    case "pronto":
      return "success";
    case "descartado":
      return "error";
    case "consumido":
    default:
      return "default";
  }
};

/**
 * Card operacional para exibição e controle de ciclo de vida de um item congelado.
 *
 * @param props.item - Dados do item congelado
 * @param props.onStartDefrost - Inicia descongelamento na geladeira
 * @param props.onMarkReady - Marca item em descongelamento como pronto
 * @param props.onConsumePortion - Baixa 1 unidade/recipiente do item
 * @param props.onSendToList - Envia item para a lista de compras ativa
 * @param props.onEdit - Abre modal de edição do item
 * @param props.onDiscard - Marca item como descartado
 * @param props.onDelete - Remove o registro do freezer
 */
export const FreezerItemCard = memo(({
  item,
  onStartDefrost,
  onMarkReady,
  onConsumePortion,
  onSendToList,
  onEdit,
  onDiscard,
  onDelete,
  alertOptions,
}: FreezerItemCardProps): ReactElement => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const storeAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const storeAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);

  const alert = getFreezerExpiryAlert(
    item,
    undefined,
    alertOptions ?? { expiringSoonDays: storeAlertDays, urgentHours: storeAlertHours },
  );
  const totalPortions = getTotalAvailablePortions(item);
  const categoryLabel =
    FREEZER_CATEGORY_PRESETS[item.categoria_freezer]?.label ?? item.categoria_freezer;
  const originLabel = FREEZER_ORIGIN_LABELS[item.origem] ?? item.origem;
  const packagingLabel = FREEZER_PACKAGING_LABELS[item.tipo_embalagem] ?? item.tipo_embalagem;
  const compartmentLabel = getCompartmentLabel(item.compartimento);
  const defrostMethodLabel =
    DEFROST_METHOD_LABELS[item.metodo_descongelamento] ?? item.metodo_descongelamento;

  const isActive = item.status !== "consumido" && item.status !== "descartado";
  const cardHighlightClass =
    alert.level === "error"
      ? "border-error/60 bg-error/5"
      : alert.level === "warning"
        ? "border-warning/60 bg-warning/5"
        : item.status === "descongelando"
          ? "border-info/50 bg-info/5"
          : "border-base-300";

  return (
    <Card
      className={`h-full flex flex-col shadow-sm transition-colors ${cardHighlightClass}`}
      testId={`freezer-card-${item.id}`}
    >
      <CardBody className="p-3 sm:p-4 flex-1 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-1.5 min-w-0">
              <SnowflakeIcon className="w-4 h-4 text-info shrink-0 mt-1" />
              <h3
                className="font-bold text-base leading-snug line-clamp-2 break-words"
                title={item.nome}
                data-testid={`freezer-card-name-${item.id}`}
              >
                {item.nome}
              </h3>
            </div>
            <p className="text-xs text-base-content/65 mt-0.5 truncate">
              {categoryLabel} · {originLabel}
            </p>
          </div>

          <Badge
            variant={getStatusBadgeVariant(item.status)}
            size="sm"
            className="shrink-0"
            data-testid={`freezer-status-badge-${item.id}`}
          >
            {FREEZER_STATUS_LABELS[item.status]}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="default" size="sm" className="badge-outline">
            {compartmentLabel}
          </Badge>
          <Badge variant="default" size="sm" className="badge-ghost">
            {formatDaysFrozenLabel(item.data_congelamento)}
          </Badge>
          {alert.label && (
            <Badge
              variant={alert.level === "error" ? "error" : alert.level === "warning" ? "warning" : "info"}
              size="sm"
              data-testid={`freezer-alert-badge-${item.id}`}
            >
              {alert.label}
            </Badge>
          )}
          {item.status === "descartado" && item.incident_id && (
            <Badge
              variant="error"
              size="sm"
              data-testid={`freezer-incident-badge-${item.id}`}
            >
              Vinculado a incidente
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-base-200/70 p-2.5 text-xs">
          <div>
            <span className="text-base-content/60 block">Quantidade / Porções</span>
            <span className="font-semibold text-base-content" data-testid={`freezer-qty-${item.id}`}>
              {item.quantidade} {item.unidade} · {totalPortions}{" "}
              {totalPortions === 1 ? "porção" : "porções"}
            </span>
          </div>
          <div>
            <span className="text-base-content/60 block">Validade no Freezer</span>
            <span className="font-semibold text-base-content">
              {formatFreezerDateBr(item.validade_congelado)}
            </span>
          </div>
          <div>
            <span className="text-base-content/60 block">Embalagem</span>
            <span className="font-medium text-base-content">
              {packagingLabel}
              {item.peso_estimado ? ` · ${item.peso_estimado}g` : ""}
            </span>
          </div>
          <div>
            <span className="text-base-content/60 block">Descongelamento</span>
            <span className="font-medium text-base-content">{defrostMethodLabel}</span>
          </div>
        </div>

        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.tags.map((tag) => (
              <span key={tag} className="badge badge-xs badge-ghost">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {item.observacoes && (
          <p className="text-xs text-base-content/75 bg-base-200/40 rounded px-2 py-1.5 border border-base-300/60">
            {item.observacoes}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2 border-t border-base-300/70">
          {item.status === "congelado" && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => onStartDefrost(item)}
              data-testid={`freezer-defrost-btn-${item.id}`}
              className="gap-1 min-h-11 sm:min-h-8"
            >
              <FireOutlined />
              <span>Descongelar</span>
            </Button>
          )}

          {item.status === "descongelando" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onMarkReady(item)}
              data-testid={`freezer-ready-btn-${item.id}`}
              title="Marcar item como descongelado"
              className="gap-1 min-h-11 sm:min-h-8"
            >
              <CheckCircleOutlined />
              <span>Descongelado</span>
            </Button>
          )}

          {isActive && item.quantidade > 0 && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => onConsumePortion(item)}
              data-testid={`freezer-consume-btn-${item.id}`}
              aria-label={`Consumir 1 porção de ${item.nome}`}
              className="min-h-11 sm:min-h-8"
            >
              Consumir (-1 porção)
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onSendToList(item)}
            data-testid={`freezer-to-list-btn-${item.id}`}
            aria-label={`Mandar ${item.nome} para lista de compras`}
            className="border border-base-300 gap-1 min-h-11 sm:min-h-8"
          >
            <ShoppingCartOutlined />
            <span>+ Lista</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onEdit(item)}
            data-testid={`freezer-edit-btn-${item.id}`}
            aria-label={`Editar ${item.nome}`}
            className="border border-base-300 min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
          >
            <EditOutlined />
          </Button>

          {isActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onDiscard(item)}
              data-testid={`freezer-discard-btn-${item.id}`}
              aria-label={`Descartar ${item.nome} (registrar perda no histórico)`}
              title="Registrar perda no histórico"
              className="border border-warning/70 bg-warning/15 text-base-content hover:bg-warning hover:text-warning-content font-medium min-h-11 sm:min-h-8"
            >
              Descartar
            </Button>
          )}

          {confirmDelete ? (
            <div className="flex items-center gap-1 ml-auto">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="border border-error text-error hover:bg-error hover:text-error-content"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete(item);
                }}
                data-testid={`freezer-confirm-delete-btn-${item.id}`}
              >
                Confirmar
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(false)}
                data-testid={`freezer-cancel-delete-btn-${item.id}`}
              >
                Cancelar
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              data-testid={`freezer-delete-btn-${item.id}`}
              aria-label={`Excluir registro de ${item.nome}`}
              title="Excluir registro permanentemente"
              className="ml-auto text-error min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
            >
              <DeleteOutlined />
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
});

FreezerItemCard.displayName = "FreezerItemCard";
