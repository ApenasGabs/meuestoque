import type { ReactElement } from "react";
import { memo } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { Badge } from "../../../components/Badge/Badge";
import { Button } from "../../../components/Button/Button";
import { Card, CardBody } from "../../../components/Card/Card";
import { WineGlassIcon } from "../../../components/Icons/WineGlassIcon";
import {
  BEVERAGE_CLASSIFICATION_LABELS,
  BEVERAGE_STATUS_LABELS,
  BEVERAGE_STORAGE_LABELS,
  BEVERAGE_THERMAL_LABELS,
  BEVERAGE_TYPE_PRESETS,
  formatBeveragePackagingPlural,
  formatVolumeMl,
  getBeverageAlert,
  getNextThermalState,
  getRemainingDosesInCurrentUnit,
  getTotalAvailableVolumeMl,
  getTotalRemainingDoses,
  isBeverageActive,
  type BeverageAlertOptions,
  type BeverageItem,
  type BeverageThermalState,
} from "../../../domain/beverageRules";
import { useExpiryAlertStore } from "../../../stores/expiryAlertStore";
import { formatDecimalPtBr, formatIsoDatePtBr } from "../../../utils/formatters";

interface BeverageItemCardProps {
  item: BeverageItem;
  onToggleThermal: (item: BeverageItem, nextState: BeverageThermalState) => void;
  onOpenBeverage: (item: BeverageItem) => void;
  onConsumeDose: (item: BeverageItem) => void;
  onOpenCustomConsume: (item: BeverageItem) => void;
  onConsumeUnit: (item: BeverageItem) => void;
  onSendToList: (item: BeverageItem) => void;
  onEdit: (item: BeverageItem) => void;
  onRequestDiscardOrDelete: (item: BeverageItem) => void;
  alertOptions?: BeverageAlertOptions;
}

const getThermalBadgeVariant = (
  state: BeverageThermalState,
): "info" | "warning" | "default" => {
  switch (state) {
    case "gelada":
      return "info";
    case "gelando":
      return "warning";
    case "ambiente":
    default:
      return "default";
  }
};

const getThermalActionLabel = (state: BeverageThermalState): string => {
  switch (state) {
    case "ambiente":
      return "Gelar";
    case "gelando":
      return "Gelada";
    case "gelada":
    default:
      return "Ambiente";
  }
};

/**
 * Card operacional para exibição e ações rápidas de uma bebida na Adega.
 *
 * @param props.item - Dados completos da bebida
 * @param props.onToggleThermal - Alterna o estado térmico (`ambiente` -> `gelando` -> `gelada`)
 * @param props.onOpenBeverage - Marca a garrafa/recipiente como aberta
 * @param props.onConsumeDose - Consome 1 dose padrão (`dose_padrao_ml`)
 * @param props.onOpenCustomConsume - Abre modal para consumo customizado (ml, doses ou unidade)
 * @param props.onConsumeUnit - Consome 1 unidade inteira
 * @param props.onSendToList - Envia a bebida para a lista de compras ativa
 * @param props.onEdit - Abre modal de edição
 * @param props.onRequestDiscardOrDelete - Abre confirmação de descarte ou exclusão
 */
export const BeverageItemCard = memo(({
  item,
  onToggleThermal,
  onOpenBeverage,
  onConsumeDose,
  onOpenCustomConsume,
  onConsumeUnit,
  onSendToList,
  onEdit,
  onRequestDiscardOrDelete,
  alertOptions,
}: BeverageItemCardProps): ReactElement => {
  const storeAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const storeAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const alert = getBeverageAlert(
    item,
    undefined,
    alertOptions ?? { expiringSoonDays: storeAlertDays, openUrgentHours: storeAlertHours },
  );
  const active = isBeverageActive(item);
  const typeLabel = BEVERAGE_TYPE_PRESETS[item.tipo_bebida]?.label ?? item.tipo_bebida;
  const storageLabel =
    BEVERAGE_STORAGE_LABELS[item.local_armazenamento] ?? item.local_armazenamento;
  const packagingPlural = formatBeveragePackagingPlural(item.tipo_embalagem, item.quantidade);
  const totalVolumeMl = getTotalAvailableVolumeMl(item);
  const remainingDosesUnit = getRemainingDosesInCurrentUnit(item);
  const totalRemainingDoses = getTotalRemainingDoses(item);
  const nextThermal = getNextThermalState(item.estado_termico);

  const cardHighlightClass =
    alert.level === "error"
      ? "border-error/70 bg-error/5"
      : alert.level === "warning"
        ? "border-warning/70 bg-warning/5"
        : item.status === "aberta"
          ? "border-primary/40"
          : "border-base-300";

  const abvLabel =
    item.classificacao === "alcoolica"
      ? item.teor_alcoolico !== null
        ? `${formatDecimalPtBr(item.teor_alcoolico, 1)}% ABV`
        : "Alcoólica"
      : "0% ABV";

  const validityLabel = item.validade_nao_aplica
    ? "Validade: Não se aplica"
    : item.data_validade
      ? `Val: ${formatIsoDatePtBr(item.data_validade)}`
      : "Validade: Não informada";

  const validityClass =
    alert.reason === "expired"
      ? "text-red-800 [[data-theme=dark]_&]:text-error font-semibold"
      : alert.reason === "expiring"
        ? "text-amber-800 [[data-theme=dark]_&]:text-warning font-semibold"
        : item.data_validade && !item.validade_nao_aplica
          ? "text-emerald-800 [[data-theme=dark]_&]:text-success font-medium"
          : "text-base-content/70";

  return (
    <Card
      className={`h-full flex flex-col shadow-sm transition-colors ${cardHighlightClass}`}
      testId={`beverage-card-${item.id}`}
    >
      <CardBody className="p-3 sm:p-4 flex-1 flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-1.5 min-w-0">
              <WineGlassIcon className="w-4 h-4 text-primary shrink-0 mt-1" />
              <h3
                className="font-bold text-base leading-snug line-clamp-2 break-words"
                title={item.nome}
                data-testid={`beverage-card-name-${item.id}`}
              >
                {item.nome}
              </h3>
            </div>
            {item.marca && (
              <p className="text-xs text-base-content/65 mt-0.5 truncate" title={item.marca}>
                {item.marca}
              </p>
            )}
          </div>

          <Badge
            variant={item.classificacao === "alcoolica" ? "primary" : "success"}
            size="sm"
            className="shrink-0 font-semibold tabular-nums"
            data-testid={`beverage-abv-badge-${item.id}`}
          >
            {abvLabel}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={item.classificacao === "alcoolica" ? "primary" : "default"}
            size="sm"
            className={
              item.classificacao === "alcoolica"
                ? "badge-outline"
                : "bg-emerald-100 text-emerald-900 border-emerald-300 [[data-theme=dark]_&]:bg-transparent [[data-theme=dark]_&]:text-success [[data-theme=dark]_&]:border-success/60 font-medium"
            }
            data-testid={`beverage-classification-badge-${item.id}`}
          >
            {item.classificacao === "alcoolica"
              ? BEVERAGE_CLASSIFICATION_LABELS.alcoolica
              : "Não alc."}
          </Badge>
          <Badge variant="default" size="sm" className="badge-ghost">
            {typeLabel}
          </Badge>
          <Badge
            variant={getThermalBadgeVariant(item.estado_termico)}
            size="sm"
            data-testid={`beverage-thermal-badge-${item.id}`}
          >
            {BEVERAGE_THERMAL_LABELS[item.estado_termico]}
          </Badge>
          {(item.status === "aberta" || !active) && (
            <Badge
              variant={
                item.status === "aberta"
                  ? "secondary"
                  : item.status === "descartada"
                    ? "error"
                    : "default"
              }
              size="sm"
              data-testid={`beverage-status-badge-${item.id}`}
            >
              {BEVERAGE_STATUS_LABELS[item.status]}
            </Badge>
          )}
        </div>

        <div className="rounded-lg bg-base-200/70 p-2.5 text-xs space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <span className="font-semibold text-base-content" data-testid={`beverage-qty-${item.id}`}>
              {item.status === "aberta"
                ? `${item.quantidade} ${packagingPlural} · ${item.volume_restante_ml} / ${item.volume_ml} ml`
                : `${item.quantidade} ${packagingPlural} · ${item.volume_ml} ml (${formatVolumeMl(totalVolumeMl)})`}
            </span>
            {active && (
              <span
                className="text-[11px] text-base-content/70 tabular-nums"
                data-testid={`beverage-doses-${item.id}`}
              >
                {item.status === "aberta"
                  ? `${remainingDosesUnit} ${remainingDosesUnit === 1 ? "dose" : "doses"} (${item.dose_padrao_ml} ml)`
                  : `${totalRemainingDoses} ${totalRemainingDoses === 1 ? "dose" : "doses"} de ${item.dose_padrao_ml} ml`}
              </span>
            )}
          </div>

          {active && item.status === "aberta" && (
            <progress
              className="progress progress-primary w-full h-1.5"
              value={item.volume_restante_ml}
              max={item.volume_ml}
              aria-label={`Volume restante de ${item.nome}: ${item.volume_restante_ml} de ${item.volume_ml} ml`}
              data-testid={`beverage-volume-progress-${item.id}`}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-base-content/75">Local: {storageLabel}</span>
            <span className={validityClass} data-testid={`beverage-validity-${item.id}`}>
              {validityLabel}
            </span>
          </div>
        </div>

        {alert.level !== "ok" && alert.label && (
          <div
            className={`text-xs font-medium px-2.5 py-1.5 rounded-md border ${
              alert.level === "error"
                ? "bg-error/10 border-error/40 text-red-800 [[data-theme=dark]_&]:text-error"
                : "bg-warning/15 border-warning/50 text-base-content"
            }`}
            role="status"
            data-testid={`beverage-alert-badge-${item.id}`}
          >
            {alert.label}
          </div>
        )}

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
          {active && (
            <>
              <Button
                type="button"
                variant={item.estado_termico === "gelada" ? "ghost" : "accent"}
                size="sm"
                onClick={() => onToggleThermal(item, nextThermal)}
                data-testid={`beverage-thermal-btn-${item.id}`}
                aria-label={`Alterar temperatura de ${item.nome} para ${BEVERAGE_THERMAL_LABELS[nextThermal]}`}
                className={`min-h-11 sm:min-h-8 ${
                  item.estado_termico === "gelada" ? "border border-base-300" : ""
                }`.trim()}
              >
                {getThermalActionLabel(item.estado_termico)}
              </Button>

              {item.status === "fechada" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenBeverage(item)}
                  data-testid={`beverage-open-btn-${item.id}`}
                  aria-label={`Abrir ${item.nome}`}
                  className="min-h-11 sm:min-h-8"
                >
                  Abrir
                </Button>
              )}

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => onConsumeDose(item)}
                data-testid={`beverage-dose-btn-${item.id}`}
                aria-label={`Consumir ${item.dose_padrao_ml} ml de ${item.nome}`}
                className="min-h-11 sm:min-h-8 tabular-nums"
              >
                -{item.dose_padrao_ml} ml
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenCustomConsume(item)}
                data-testid={`beverage-custom-consume-btn-${item.id}`}
                aria-label={`Consumo customizado de ${item.nome}`}
                className="border border-base-300 min-h-11 sm:min-h-8"
              >
                Dose/ml
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onConsumeUnit(item)}
                data-testid={`beverage-consume-unit-btn-${item.id}`}
                aria-label={`Consumir 1 unidade de ${item.nome}`}
                className="border border-base-300 min-h-11 sm:min-h-8"
              >
                Consumir -1
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onSendToList(item)}
            data-testid={`beverage-to-list-btn-${item.id}`}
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
            data-testid={`beverage-edit-btn-${item.id}`}
            aria-label={`Editar ${item.nome}`}
            className="border border-base-300 min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
          >
            <EditOutlined />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onRequestDiscardOrDelete(item)}
            data-testid={`beverage-discard-btn-${item.id}`}
            aria-label={`Descartar ou excluir ${item.nome}`}
            title={active ? "Descartar ou excluir" : "Excluir registro"}
            className="ml-auto text-error border border-error/40 hover:bg-error hover:text-error-content min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
          >
            <DeleteOutlined />
          </Button>
        </div>
      </CardBody>
    </Card>
  );
});

BeverageItemCard.displayName = "BeverageItemCard";
