import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Button } from "../../../components/Button/Button";
import { Drawer } from "../../../components/Drawer/Drawer";
import { getStockItems, type StockItemRecord } from "../../../lib/webData";
import type { LossTargetItem } from "../../inventory/components/loss/RegisterLossDrawer";

interface AddItemsToIncidentDrawerProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  incidentTitle: string;
  onConfirmItems: (items: LossTargetItem[]) => void;
}

/**
 * Drawer allowing the user to pick stock items to attach to an existing loss incident.
 */
export const AddItemsToIncidentDrawer = ({
  open,
  onClose,
  groupId,
  incidentTitle,
  onConfirmItems,
}: AddItemsToIncidentDrawerProps): ReactElement | null => {
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !groupId) return;
    let cancelled = false;

    void getStockItems(groupId)
      .then((items) => {
        if (!cancelled) {
          setStockItems(items.filter((item) => Number(item.quantidade) > 0));
        }
      })
      .catch(() => {
        if (!cancelled) setStockItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, groupId]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return stockItems;
    return stockItems.filter(
      (item) =>
        item.nome.toLowerCase().includes(query) ||
        item.categoria.toLowerCase().includes(query),
    );
  }, [stockItems, search]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleContinue = () => {
    const selected: LossTargetItem[] = stockItems
      .filter((item) => selectedIds.has(item.id))
      .map((item) => ({
        id: item.id,
        name: item.nome,
        quantity: Number(item.quantidade),
        unit: item.unidade,
        portionSize: item.tamanho_porcao,
      }));
    if (selected.length === 0) return;
    onConfirmItems(selected);
  };

  if (!open) return null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Adicionar itens ao incidente"
      subtitle={incidentTitle}
    >
      <div className="space-y-3">
        <input
          type="search"
          className="input input-bordered w-full min-h-11"
          placeholder="Buscar item no estoque..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="incident-picker-search"
        />

        {loading ? (
          <div className="flex justify-center py-8">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="text-sm text-base-content/60 text-center py-6">
            Nenhum item disponível no estoque.
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {filteredItems.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <label
                  key={item.id}
                  data-testid={`incident-picker-item-${item.id}`}
                  className={`flex items-center justify-between gap-3 p-3 rounded-lg border cursor-pointer min-h-11 ${
                    checked
                      ? "border-primary bg-primary/10"
                      : "border-base-300 bg-base-100 hover:bg-base-200/40"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-primary checkbox-sm"
                      checked={checked}
                      onChange={() => toggleItem(item.id)}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-base-content truncate">{item.nome}</p>
                      <p className="text-xs text-base-content/60 truncate">
                        {item.quantidade} {item.unidade} · {item.categoria}
                      </p>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-2 pt-2 border-t border-base-300">
          <Button
            type="button"
            variant="ghost"
            className="flex-1 min-h-11 border border-base-300"
            onClick={onClose}
            data-testid="incident-picker-cancel"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            className="flex-1 min-h-11"
            disabled={selectedIds.size === 0}
            onClick={handleContinue}
            data-testid="incident-picker-continue"
          >
            Continuar ({selectedIds.size})
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
