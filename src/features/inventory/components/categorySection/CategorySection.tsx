import type { ReactElement } from "react";
import { useState } from "react";
import { Button } from "../../../../components/Button/Button";
import { Badge } from "../../../../components/Badge/Badge";
import type { StockLotRecord } from "../../../../lib/webData";
import type { InventoryProduct } from "../../types";
import {
  findMatchingAlarmForItem,
  type PriceAlarm,
} from "../../../../services/priceAlarmService";
import { SyncOutlined } from "@ant-design/icons";
import { countStockAlerts, type ExpiryAlertWindow } from "../../../../utils/stockStatus";
import { ProductCard } from "../productCard/ProductCard";

interface CategorySectionProps {
  name: string;
  products: InventoryProduct[];
  onEdit: (product: InventoryProduct) => void;
  onAddToList: (product: InventoryProduct) => void;
  onRemove: (id: string) => void;
  onArchive?: (product: InventoryProduct) => Promise<void> | void;
  onRestore?: (product: InventoryProduct) => Promise<void> | void;
  onConsume: (product: InventoryProduct) => void;
  onConsumeLot?: (product: InventoryProduct, lot: StockLotRecord, amount: number) => void;
  onOpenCustomConsume: (product: InventoryProduct) => void;
  onCardClick?: (product: InventoryProduct) => void;
  onViewHistory?: (product: InventoryProduct) => void;
  priceAlarms?: PriceAlarm[];
  onConfigureAlarm?: (product: InventoryProduct) => void;
  expiryAlertWindow?: Partial<ExpiryAlertWindow>;
}

/**
 * Collapsible section for grouping products by category in the StockView.
 * 
 * Features:
 * - Expand/Collapse toggle with sticky header
 * - Summary badges for low stock and auto-consumption items
 * - Responsive grid layout for product cards
 * 
 * @param props.name - The name of the category (or "Pendentes de Validade")
 * @param props.products - List of products belonging to this category
 * @param props.onEdit - Handler for editing a product
 * @param props.onAddToList - Handler for adding to shopping list
 * @param props.onRemove - Handler for product deletion
 * @param props.onConsume - Handler for quick consumption (default portion)
 * @param props.onOpenCustomConsume - Handler for opening the custom portion drawer
 */
export const CategorySection = ({
  name,
  products,
  onEdit,
  onAddToList,
  onRemove,
  onArchive,
  onRestore,
  onConsume,
  onConsumeLot,
  onOpenCustomConsume,
  onCardClick,
  onViewHistory,
  priceAlarms = [],
  onConfigureAlarm,
  expiryAlertWindow,
}: CategorySectionProps): ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(true);
  const { lowCount: lowStockCount, outCount: outOfStockCount } = countStockAlerts(products);
  const autoConsumeCount = products.filter((p) => (p.consumeValue ?? 0) > 0).length;

  return (
    <section className="space-y-2">
      <Button
        variant="ghost"
        className="w-full justify-between px-3 py-2 rounded-lg bg-base-100 border border-base-300"
        onClick={() => setExpanded((previous) => !previous)}
      >
        <span className="flex items-center gap-2 text-sm font-semibold truncate">
          <span className="truncate">{name}</span>
          <span className="text-xs text-base-content/60 flex-shrink-0">({products.length})</span>
        </span>
        <span className="flex items-center gap-1">
          {autoConsumeCount > 0 && (
            <Badge variant="info" size="sm" className="gap-1">
              <SyncOutlined aria-hidden="true" />
              <span>{autoConsumeCount}</span>
            </Badge>
          )}
          {outOfStockCount > 0 && (
            <Badge variant="error" size="sm">
              {outOfStockCount} zerado{outOfStockCount > 1 ? "s" : ""}
            </Badge>
          )}
          {lowStockCount > 0 && (
            <Badge variant="warning" size="sm">
              {lowStockCount} baixo{lowStockCount > 1 ? "s" : ""}
            </Badge>
          )}
        </span>
      </Button>

      {expanded && (
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
          data-testid="category-products-grid"
        >
          {products.map((product) => {
            const matchingAlarm = findMatchingAlarmForItem(priceAlarms, {
              sourceType: "stock",
              sourceItemId: product.id,
              itemName: product.name,
            });

            return (
              <ProductCard
                key={product.id}
                product={product}
                onEdit={onEdit}
                onAddToList={onAddToList}
                onRemove={onRemove}
                onArchive={onArchive}
                onRestore={onRestore}
                onConsume={onConsume}
                onConsumeLot={onConsumeLot}
                onOpenCustomConsume={onOpenCustomConsume}
                onCardClick={onCardClick}
                onViewHistory={onViewHistory}
                priceAlarm={matchingAlarm}
                onConfigureAlarm={onConfigureAlarm}
                expiryAlertWindow={expiryAlertWindow}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
