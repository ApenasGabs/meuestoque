import type { FormEvent, ReactElement } from "react";
import { useState } from "react";
import { Button } from "../../../components/Button/Button";
import { Checkbox } from "../../../components/Checkbox/Checkbox";
import { Input } from "../../../components/Input/Input";
import { Modal, ModalActions } from "../../../components/Modal/Modal";
import { Select } from "../../../components/Select/Select";
import { Textarea } from "../../../components/Textarea/Textarea";
import {
  computeSuggestedFreezerExpiry,
  DEFROST_METHOD_LABELS,
  formatLocalIsoDate,
  FREEZER_CATEGORY_PRESETS,
  FREEZER_COMPARTMENT_LABELS,
  FREEZER_ORIGIN_LABELS,
  FREEZER_PACKAGING_LABELS,
  FREEZER_STATUS_LABELS,
  FREEZER_UNIT_OPTIONS,
  parseFreezerTagsInput,
  type DefrostMethod,
  type FreezerCategory,
  type FreezerItem,
  type FreezerItemInput,
  type FreezerOrigin,
  type FreezerPackaging,
  type FreezerStatus,
  type FreezerUnit,
} from "../../../domain/freezerRules";

interface FreezerItemModalProps {
  open: boolean;
  item: FreezerItem | null;
  onClose: () => void;
  onSave: (payload: FreezerItemInput) => Promise<void> | void;
}

/**
 * Modal de cadastro e edição completa de itens congelados com presets de conservação térmica.
 *
 * @param props.open - Visibilidade do modal
 * @param props.item - Item existente para edição ou null para novo item
 * @param props.onClose - Callback ao fechar
 * @param props.onSave - Callback ao salvar o formulário validado
 */
export const FreezerItemModal = ({
  open,
  item,
  onClose,
  onSave,
}: FreezerItemModalProps): ReactElement => {
  const todayIso = formatLocalIsoDate(new Date());
  const initialCategory: FreezerCategory = item?.categoria_freezer ?? "pratos_prontos";
  const initialPreset = FREEZER_CATEGORY_PRESETS[initialCategory];

  const [nome, setNome] = useState<string>(item?.nome ?? "");
  const [origem, setOrigem] = useState<FreezerOrigin>(item?.origem ?? "caseiro");
  const [categoria, setCategoria] = useState<FreezerCategory>(initialCategory);
  const [tagsText, setTagsText] = useState<string>(item?.tags.join(", ") ?? "");

  const [dataCongelamento, setDataCongelamento] = useState<string>(
    item?.data_congelamento ?? todayIso,
  );
  const [autoValidity, setAutoValidity] = useState<boolean>(
    item?.sugestao_automatica_validade ?? true,
  );
  const [validadeCongelado, setValidadeCongelado] = useState<string>(
    item?.validade_congelado ?? computeSuggestedFreezerExpiry(todayIso, initialCategory),
  );
  const [diasDescongelado, setDiasDescongelado] = useState<string>(
    String(item?.dias_validade_descongelado ?? initialPreset.defrostedDays),
  );

  const [quantidade, setQuantidade] = useState<string>(String(item?.quantidade ?? 1));
  const [unidade, setUnidade] = useState<FreezerUnit>(item?.unidade ?? "pote");
  const [porcoesPorRecipiente, setPorcoesPorRecipiente] = useState<string>(
    String(item?.porcoes_por_recipiente ?? 1),
  );
  const [pesoEstimado, setPesoEstimado] = useState<string>(
    item?.peso_estimado !== null && item?.peso_estimado !== undefined
      ? String(item.peso_estimado)
      : "",
  );
  const [tipoEmbalagem, setTipoEmbalagem] = useState<FreezerPackaging>(
    item?.tipo_embalagem ?? "pote_plastico",
  );

  const [compartimento, setCompartimento] = useState<string>(
    item?.compartimento ?? "gaveta_meio_1",
  );
  const [status, setStatus] = useState<FreezerStatus>(item?.status ?? "congelado");
  const [metodoDescongelamento, setMetodoDescongelamento] = useState<DefrostMethod>(
    item?.metodo_descongelamento ?? initialPreset.defaultMethod,
  );
  const [observacoes, setObservacoes] = useState<string>(item?.observacoes ?? "");

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const applyPresetValues = (nextCategory: FreezerCategory, nextFreezeDate: string): void => {
    const preset = FREEZER_CATEGORY_PRESETS[nextCategory];
    setValidadeCongelado(computeSuggestedFreezerExpiry(nextFreezeDate, nextCategory));
    setDiasDescongelado(String(preset.defrostedDays));
    setMetodoDescongelamento(preset.defaultMethod);
  };

  const handleCategoryChange = (nextCategory: FreezerCategory): void => {
    setCategoria(nextCategory);
    if (autoValidity) {
      applyPresetValues(nextCategory, dataCongelamento);
    }
  };

  const handleFreezeDateChange = (nextDate: string): void => {
    setDataCongelamento(nextDate);
    if (autoValidity && nextDate) {
      setValidadeCongelado(computeSuggestedFreezerExpiry(nextDate, categoria));
    }
  };

  const handleAutoToggle = (enabled: boolean): void => {
    setAutoValidity(enabled);
    if (enabled) {
      applyPresetValues(categoria, dataCongelamento || todayIso);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = nome.trim();
    if (!trimmedName) {
      setFormError("Informe o nome do alimento ou marmita.");
      return;
    }

    const parsedQty = Number.parseFloat(quantidade.replace(",", "."));
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setFormError("Informe uma quantidade válida (maior ou igual a zero).");
      return;
    }

    const parsedPortions = Number.parseInt(porcoesPorRecipiente, 10);
    if (!Number.isFinite(parsedPortions) || parsedPortions < 1) {
      setFormError("Porções por recipiente deve ser pelo menos 1.");
      return;
    }

    const parsedDefrostDays = Number.parseInt(diasDescongelado, 10);
    if (!Number.isFinite(parsedDefrostDays) || parsedDefrostDays < 0) {
      setFormError("Dias após descongelamento deve ser maior ou igual a zero.");
      return;
    }

    const parsedWeight = pesoEstimado.trim() ? Number.parseInt(pesoEstimado, 10) : null;
    if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight < 0)) {
      setFormError("Peso estimado deve ser um valor em gramas válido.");
      return;
    }

    if (!dataCongelamento || !validadeCongelado) {
      setFormError("Informe as datas de congelamento e validade.");
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        id: item?.id,
        nome: trimmedName,
        origem,
        categoria_freezer: categoria,
        tags: parseFreezerTagsInput(tagsText),
        data_congelamento: dataCongelamento,
        validade_congelado: validadeCongelado,
        dias_validade_descongelado: parsedDefrostDays,
        sugestao_automatica_validade: autoValidity,
        quantidade: parsedQty,
        unidade,
        porcoes_por_recipiente: parsedPortions,
        peso_estimado: parsedWeight,
        tipo_embalagem: tipoEmbalagem,
        compartimento,
        status: item ? status : "congelado",
        metodo_descongelamento: metodoDescongelamento,
        observacoes: observacoes.trim() || null,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Falha ao salvar item congelado.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? "Editar item congelado" : "Novo item no freezer"}
      subtitle="Mapeamento térmico, porções, embalagem e local no congelador"
      testId="freezer-item-modal"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {formError && (
          <div className="alert alert-error text-xs py-2" role="alert" data-testid="freezer-form-error">
            <span>{formError}</span>
          </div>
        )}

        <Input
          label="Nome do alimento"
          placeholder="Ex: Feijão Preto Cozido, Filé de Frango"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          data-testid="freezer-input-nome"
          required
        />

        <div className="grid grid-cols-1! sm:grid-cols-2! gap-3">
          <Select
            label="Origem"
            value={origem}
            onChange={(e) => setOrigem(e.target.value as FreezerOrigin)}
            options={Object.entries(FREEZER_ORIGIN_LABELS).map(([value, label]) => ({
              value,
              label,
            }))}
            data-testid="freezer-select-origem"
          />

          <Select
            label="Categoria no freezer"
            value={categoria}
            onChange={(e) => handleCategoryChange(e.target.value as FreezerCategory)}
            options={Object.entries(FREEZER_CATEGORY_PRESETS).map(([value, preset]) => ({
              value,
              label: preset.label,
            }))}
            data-testid="freezer-select-categoria"
          />
        </div>

        <div className="rounded-lg border border-base-300 bg-base-200/50 p-3 space-y-3">
          <Checkbox
            label="Sugerir validade pela categoria (segurança alimentar)"
            checked={autoValidity}
            onChange={(e) => handleAutoToggle(e.target.checked)}
            data-testid="freezer-checkbox-auto-validade"
          />

          <div className="grid grid-cols-1! sm:grid-cols-2! gap-3">
            <Input
              type="date"
              label="Data de congelamento"
              value={dataCongelamento}
              onChange={(e) => handleFreezeDateChange(e.target.value)}
              data-testid="freezer-input-data-congelamento"
              required
            />
            <Input
              type="date"
              label="Validade congelado"
              value={validadeCongelado}
              onChange={(e) => {
                setAutoValidity(false);
                setValidadeCongelado(e.target.value);
              }}
              data-testid="freezer-input-validade-congelado"
              required
            />
          </div>
          <Input
            type="number"
            min="0"
            step="1"
            label="Dias na geladeira após descongelar"
            value={diasDescongelado}
            onChange={(e) => setDiasDescongelado(e.target.value)}
            data-testid="freezer-input-dias-descongelado"
          />
        </div>

        <div className="grid grid-cols-2! sm:grid-cols-4! gap-3">
          <Input
            type="number"
            min="0"
            step="0.1"
            label="Quantidade"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            data-testid="freezer-input-quantidade"
          />
          <Select
            label="Unidade"
            value={unidade}
            onChange={(e) => setUnidade(e.target.value as FreezerUnit)}
            options={FREEZER_UNIT_OPTIONS}
            data-testid="freezer-select-unidade"
          />
          <Input
            type="number"
            min="1"
            step="1"
            label="Porções / unid."
            value={porcoesPorRecipiente}
            onChange={(e) => setPorcoesPorRecipiente(e.target.value)}
            data-testid="freezer-input-porcoes"
          />
          <Input
            type="number"
            min="0"
            step="10"
            label="Peso (g)"
            placeholder="450"
            value={pesoEstimado}
            onChange={(e) => setPesoEstimado(e.target.value)}
            data-testid="freezer-input-peso"
          />
        </div>

        <div className="grid grid-cols-1! sm:grid-cols-2! gap-3">
          <Select
            label="Embalagem / Recipiente"
            value={tipoEmbalagem}
            onChange={(e) => setTipoEmbalagem(e.target.value as FreezerPackaging)}
            options={Object.entries(FREEZER_PACKAGING_LABELS).map(([value, label]) => ({
              value,
              label,
            }))}
            data-testid="freezer-select-embalagem"
          />

          <Select
            label="Compartimento / Gaveta"
            value={compartimento}
            onChange={(e) => setCompartimento(e.target.value)}
            options={Object.entries(FREEZER_COMPARTMENT_LABELS).map(([value, label]) => ({
              value,
              label,
            }))}
            data-testid="freezer-select-compartimento"
          />
        </div>

        <div className="grid grid-cols-1! sm:grid-cols-2! gap-3">
          <Select
            label="Método de descongelamento"
            value={metodoDescongelamento}
            onChange={(e) => setMetodoDescongelamento(e.target.value as DefrostMethod)}
            options={Object.entries(DEFROST_METHOD_LABELS).map(([value, label]) => ({
              value,
              label,
            }))}
            data-testid="freezer-select-metodo"
          />

          {item && (
            <Select
              label="Status atual"
              value={status}
              onChange={(e) => setStatus(e.target.value as FreezerStatus)}
              options={Object.entries(FREEZER_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
              data-testid="freezer-select-status"
            />
          )}
        </div>

        <Input
          label="Tags (separadas por vírgula)"
          placeholder="low-carb, almoço, sem glúten"
          value={tagsText}
          onChange={(e) => setTagsText(e.target.value)}
          data-testid="freezer-input-tags"
        />

        <Textarea
          label="Observações de preparo"
          placeholder="Ex: Reaquecer em fogo baixo com 50ml de água; não recongelar."
          rows={2}
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          data-testid="freezer-input-observacoes"
        />

        <ModalActions>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            data-testid="freezer-modal-cancel"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            data-testid="freezer-modal-save"
          >
            {submitting ? "Salvando..." : item ? "Salvar alterações" : "Adicionar ao freezer"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
};
