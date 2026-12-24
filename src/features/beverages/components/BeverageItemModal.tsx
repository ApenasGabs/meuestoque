import type { FormEvent, ReactElement } from "react";
import { useMemo, useState } from "react";
import { Button } from "../../../components/Button/Button";
import { Checkbox } from "../../../components/Checkbox/Checkbox";
import { Input } from "../../../components/Input/Input";
import { Modal } from "../../../components/Modal/Modal";
import { Select } from "../../../components/Select/Select";
import { Textarea } from "../../../components/Textarea/Textarea";
import {
  ALCOHOLIC_BEVERAGE_TYPES,
  BEVERAGE_PACKAGING_LABELS,
  BEVERAGE_STATUS_LABELS,
  BEVERAGE_STORAGE_LABELS,
  BEVERAGE_THERMAL_LABELS,
  BEVERAGE_TYPE_PRESETS,
  DEFAULT_BEVERAGE_DOSE_ML,
  NON_ALCOHOLIC_BEVERAGE_TYPES,
  parseBeverageTagsInput,
  type BeverageClassification,
  type BeverageItem,
  type BeverageItemInput,
  type BeveragePackaging,
  type BeverageStatus,
  type BeverageStorageLocation,
  type BeverageThermalState,
  type BeverageType,
} from "../../../domain/beverageRules";

interface BeverageItemModalProps {
  open: boolean;
  item: BeverageItem | null;
  onClose: () => void;
  onSave: (payload: BeverageItemInput) => Promise<void> | void;
}

const THERMAL_OPTIONS: BeverageThermalState[] = ["ambiente", "gelando", "gelada"];

/**
 * Modal de cadastro e edição de bebidas na Adega com classificação dinâmica,
 * campo % ABV exclusivo para alcoólicas, dose padrão em ml e validade em destaque.
 *
 * @param props.open - Visibilidade do modal
 * @param props.item - Bebida existente para edição ou null para novo cadastro
 * @param props.onClose - Callback ao fechar
 * @param props.onSave - Callback ao salvar o formulário validado
 */
export const BeverageItemModal = ({
  open,
  item,
  onClose,
  onSave,
}: BeverageItemModalProps): ReactElement => {
  const initialClassificacao: BeverageClassification = item?.classificacao ?? "alcoolica";
  const initialTipo: BeverageType = item?.tipo_bebida ?? "vinho";
  const initialPreset = BEVERAGE_TYPE_PRESETS[initialTipo];

  const [classificacao, setClassificacao] =
    useState<BeverageClassification>(initialClassificacao);
  const [nome, setNome] = useState<string>(item?.nome ?? "");
  const [marca, setMarca] = useState<string>(item?.marca ?? "");
  const [tipoBebida, setTipoBebida] = useState<BeverageType>(initialTipo);
  const [teorAlcoolico, setTeorAlcoolico] = useState<string>(
    item?.teor_alcoolico !== null && item?.teor_alcoolico !== undefined
      ? String(item.teor_alcoolico)
      : "",
  );
  const [dosePadraoMl, setDosePadraoMl] = useState<string>(
    String(item?.dose_padrao_ml ?? initialPreset.defaultDoseMl ?? DEFAULT_BEVERAGE_DOSE_ML),
  );
  const [quantidade, setQuantidade] = useState<string>(String(item?.quantidade ?? 1));
  const [tipoEmbalagem, setTipoEmbalagem] = useState<BeveragePackaging>(
    item?.tipo_embalagem ?? initialPreset.defaultPackaging,
  );
  const [volumeMl, setVolumeMl] = useState<string>(
    String(item?.volume_ml ?? initialPreset.defaultVolumeMl),
  );
  const [volumeRestanteMl, setVolumeRestanteMl] = useState<string>(
    String(item?.volume_restante_ml ?? item?.volume_ml ?? initialPreset.defaultVolumeMl),
  );
  const [localArmazenamento, setLocalArmazenamento] = useState<BeverageStorageLocation>(
    item?.local_armazenamento ?? initialPreset.defaultStorage,
  );
  const [estadoTermico, setEstadoTermico] = useState<BeverageThermalState>(
    item?.estado_termico ?? "ambiente",
  );
  const [status, setStatus] = useState<BeverageStatus>(item?.status ?? "fechada");
  const [dataValidade, setDataValidade] = useState<string>(item?.data_validade ?? "");
  const [validadeNaoAplica, setValidadeNaoAplica] = useState<boolean>(
    item?.validade_nao_aplica ?? initialPreset.defaultValidityNotApplicable,
  );
  const [diasValidadeAberta, setDiasValidadeAberta] = useState<string>(
    item?.dias_validade_aberta !== null && item?.dias_validade_aberta !== undefined
      ? String(item.dias_validade_aberta)
      : initialPreset.defaultOpenDays !== null
        ? String(initialPreset.defaultOpenDays)
        : "",
  );
  const [tagsText, setTagsText] = useState<string>(item?.tags.join(", ") ?? "");
  const [observacoes, setObservacoes] = useState<string>(item?.observacoes ?? "");

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const availableTypes = useMemo(
    () =>
      classificacao === "alcoolica"
        ? ALCOHOLIC_BEVERAGE_TYPES
        : NON_ALCOHOLIC_BEVERAGE_TYPES,
    [classificacao],
  );

  const applyTypePresetIfNew = (nextType: BeverageType): void => {
    if (item) return;
    const preset = BEVERAGE_TYPE_PRESETS[nextType];
    setVolumeMl(String(preset.defaultVolumeMl));
    setVolumeRestanteMl(String(preset.defaultVolumeMl));
    setDosePadraoMl(String(preset.defaultDoseMl));
    setTipoEmbalagem(preset.defaultPackaging);
    setLocalArmazenamento(preset.defaultStorage);
    setValidadeNaoAplica(preset.defaultValidityNotApplicable);
    if (preset.defaultValidityNotApplicable) {
      setDataValidade("");
    }
    setDiasValidadeAberta(
      preset.defaultOpenDays !== null ? String(preset.defaultOpenDays) : "",
    );
  };

  const handleClassificationChange = (nextClassificacao: BeverageClassification): void => {
    setClassificacao(nextClassificacao);
    const list =
      nextClassificacao === "alcoolica"
        ? ALCOHOLIC_BEVERAGE_TYPES
        : NON_ALCOHOLIC_BEVERAGE_TYPES;
    if (!list.includes(tipoBebida as never)) {
      const nextType = nextClassificacao === "alcoolica" ? "vinho" : "agua_tonica";
      setTipoBebida(nextType);
      applyTypePresetIfNew(nextType);
    }
    if (nextClassificacao === "nao_alcoolica") {
      setTeorAlcoolico("");
    }
  };

  const handleTypeChange = (nextType: BeverageType): void => {
    setTipoBebida(nextType);
    applyTypePresetIfNew(nextType);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = nome.trim();
    if (!trimmedName) {
      setFormError("Informe o nome da bebida.");
      return;
    }

    const parsedQty = Number.parseInt(quantidade, 10);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setFormError("Informe uma quantidade válida (maior ou igual a zero).");
      return;
    }

    const parsedVolume = Number.parseInt(volumeMl, 10);
    if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
      setFormError("Informe o volume por unidade em ml (maior que zero).");
      return;
    }

    const parsedDose = Number.parseInt(dosePadraoMl, 10);
    if (!Number.isFinite(parsedDose) || parsedDose <= 0) {
      setFormError("Informe a dose padrão em ml (maior que zero).");
      return;
    }

    const parsedRemaining = item
      ? Number.parseInt(volumeRestanteMl, 10)
      : parsedVolume;
    if (
      item &&
      (!Number.isFinite(parsedRemaining) || parsedRemaining < 0 || parsedRemaining > parsedVolume)
    ) {
      setFormError("Volume restante deve estar entre 0 e o volume total da unidade.");
      return;
    }

    let parsedAbv: number | null = null;
    if (classificacao === "alcoolica" && teorAlcoolico.trim()) {
      parsedAbv = Number.parseFloat(teorAlcoolico.replace(",", "."));
      if (!Number.isFinite(parsedAbv) || parsedAbv < 0 || parsedAbv > 100) {
        setFormError("O teor alcoólico (% ABV) deve estar entre 0 e 100.");
        return;
      }
    }

    const parsedOpenDays = diasValidadeAberta.trim()
      ? Number.parseInt(diasValidadeAberta, 10)
      : null;
    if (parsedOpenDays !== null && (!Number.isFinite(parsedOpenDays) || parsedOpenDays < 0)) {
      setFormError("Dias após abertura deve ser maior ou igual a zero.");
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        id: item?.id,
        nome: trimmedName,
        marca: marca.trim() || null,
        classificacao,
        tipo_bebida: tipoBebida,
        teor_alcoolico: parsedAbv,
        quantidade: parsedQty,
        volume_ml: parsedVolume,
        volume_restante_ml: parsedRemaining,
        dose_padrao_ml: parsedDose,
        tipo_embalagem: tipoEmbalagem,
        local_armazenamento: localArmazenamento,
        estado_termico: estadoTermico,
        status: item ? status : "fechada",
        data_validade: validadeNaoAplica ? null : dataValidade || null,
        validade_nao_aplica: validadeNaoAplica,
        dias_validade_aberta: parsedOpenDays,
        tags: parseBeverageTagsInput(tagsText),
        observacoes: observacoes.trim() || null,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Falha ao salvar bebida.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? "Editar Bebida na Adega" : "Nova Bebida na Adega"}
      subtitle="Controle de teor alcoólico, doses em ml, local e validade"
      testId="beverage-item-modal"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
        <div className="space-y-3 pb-3">
          {formError && (
            <div
              className="alert alert-error text-xs py-2"
              role="alert"
              data-testid="beverage-form-error"
            >
              <span>{formError}</span>
            </div>
          )}

          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-base-200 p-1 border border-base-300"
            role="group"
            aria-label="Classificação da bebida"
          >
            <button
              type="button"
              onClick={() => handleClassificationChange("alcoolica")}
              data-testid="beverage-class-alcoolica"
              aria-pressed={classificacao === "alcoolica"}
              className={`btn btn-sm min-h-11 sm:min-h-9 rounded-lg ${
                classificacao === "alcoolica"
                  ? "btn-primary"
                  : "btn-ghost text-base-content/75"
              }`}
            >
              Alcoólica
            </button>
            <button
              type="button"
              onClick={() => handleClassificationChange("nao_alcoolica")}
              data-testid="beverage-class-nao_alcoolica"
              aria-pressed={classificacao === "nao_alcoolica"}
              className={`btn btn-sm min-h-11 sm:min-h-9 rounded-lg ${
                classificacao === "nao_alcoolica"
                  ? "btn-success"
                  : "btn-ghost text-base-content/75"
              }`}
            >
              Não alcoólica
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nome da bebida *"
              placeholder={
                classificacao === "alcoolica"
                  ? "Ex: Vinho Tinto Malbec Reserva"
                  : "Ex: Água Tônica Zero"
              }
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              data-testid="beverage-input-nome"
              required
            />
            <Input
              label="Marca"
              placeholder="Ex: Catena Zapata, Schweppes"
              value={marca}
              onChange={(e) => setMarca(e.target.value)}
              data-testid="beverage-input-marca"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={`Tipo (${classificacao === "alcoolica" ? "Alcoólica" : "Não alcoólica"}) *`}
              value={tipoBebida}
              onChange={(e) => handleTypeChange(e.target.value as BeverageType)}
              options={availableTypes.map((type) => ({
                value: type,
                label: BEVERAGE_TYPE_PRESETS[type].label,
              }))}
              data-testid="beverage-select-tipo"
            />

            {classificacao === "alcoolica" ? (
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  label="% ABV"
                  placeholder="13.5"
                  value={teorAlcoolico}
                  onChange={(e) => setTeorAlcoolico(e.target.value)}
                  data-testid="beverage-input-abv"
                />
                <Input
                  type="number"
                  min="1"
                  step="1"
                  label="Dose (ml)"
                  value={dosePadraoMl}
                  onChange={(e) => setDosePadraoMl(e.target.value)}
                  data-testid="beverage-input-dose"
                />
              </div>
            ) : (
              <Input
                type="number"
                min="1"
                step="1"
                label="Dose padrão (ml)"
                value={dosePadraoMl}
                onChange={(e) => setDosePadraoMl(e.target.value)}
                data-testid="beverage-input-dose"
              />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <Input
              type="number"
              min="0"
              step="1"
              label="Quantidade"
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              data-testid="beverage-input-quantidade"
            />
            <Input
              type="number"
              min="1"
              step="1"
              label="Volume (ml)"
              value={volumeMl}
              onChange={(e) => setVolumeMl(e.target.value)}
              data-testid="beverage-input-volume"
            />
            <div className="col-span-2 sm:col-span-1">
              <Select
                label="Embalagem"
                value={tipoEmbalagem}
                onChange={(e) => setTipoEmbalagem(e.target.value as BeveragePackaging)}
                options={Object.entries(BEVERAGE_PACKAGING_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                data-testid="beverage-select-embalagem"
              />
            </div>
          </div>

          {item && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                type="number"
                min="0"
                max={volumeMl || undefined}
                step="1"
                label="Volume restante na unidade (ml)"
                value={volumeRestanteMl}
                onChange={(e) => setVolumeRestanteMl(e.target.value)}
                data-testid="beverage-input-volume-restante"
              />
              <Select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as BeverageStatus)}
                options={Object.entries(BEVERAGE_STATUS_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                data-testid="beverage-select-status"
              />
            </div>
          )}

          <div className="rounded-lg border border-primary/30 bg-base-200/60 p-3 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                type="date"
                label="Data de Validade"
                value={dataValidade}
                disabled={validadeNaoAplica}
                onChange={(e) => setDataValidade(e.target.value)}
                data-testid="beverage-input-validade"
              />
              <Input
                type="number"
                min="0"
                step="1"
                label="Dias após abrir (opcional)"
                placeholder="Ex: 4"
                value={diasValidadeAberta}
                onChange={(e) => setDiasValidadeAberta(e.target.value)}
                data-testid="beverage-input-open-days"
              />
            </div>
            <Checkbox
              label="Validade não se aplica"
              checked={validadeNaoAplica}
              onChange={(e) => {
                setValidadeNaoAplica(e.target.checked);
                if (e.target.checked) {
                  setDataValidade("");
                }
              }}
              data-testid="beverage-checkbox-no-validity"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <Select
              label="Local de armazenamento"
              value={localArmazenamento}
              onChange={(e) =>
                setLocalArmazenamento(e.target.value as BeverageStorageLocation)
              }
              options={Object.entries(BEVERAGE_STORAGE_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
              data-testid="beverage-select-local"
            />

            <div className="w-full">
              <span className="label-text text-xs font-medium block mb-1.5">
                Estado Térmico
              </span>
              <div
                className="grid grid-cols-3 gap-1 rounded-lg bg-base-200 p-1 border border-base-300"
                role="group"
                aria-label="Estado térmico da bebida"
              >
                {THERMAL_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setEstadoTermico(option)}
                    data-testid={`beverage-thermal-${option}`}
                    aria-pressed={estadoTermico === option}
                    className={`btn btn-xs min-h-10 sm:min-h-8 ${
                      estadoTermico === option
                        ? option === "gelada"
                          ? "btn-info"
                          : option === "gelando"
                            ? "btn-warning"
                            : "btn-primary"
                        : "btn-ghost"
                    }`}
                  >
                    {BEVERAGE_THERMAL_LABELS[option]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Input
            label="Tags (separadas por vírgula)"
            placeholder="reserva, tinto, festa"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            data-testid="beverage-input-tags"
          />

          <Textarea
            label="Observações"
            placeholder="Notas de harmonização, ocasião ou armazenamento..."
            rows={2}
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            data-testid="beverage-input-observacoes"
          />
        </div>

        <div className="sticky bottom-0 bg-base-100 border-t border-base-300 pt-3 pb-1 flex items-center justify-end gap-2 z-10">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            data-testid="beverage-modal-cancel"
            className="min-h-11 sm:min-h-9"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            data-testid="beverage-modal-save"
            className="min-h-11 sm:min-h-9"
          >
            {submitting ? "Salvando..." : item ? "Salvar alterações" : "Salvar Bebida"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
