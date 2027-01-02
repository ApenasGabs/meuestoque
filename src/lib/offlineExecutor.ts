import {
  deleteBeverageItemInSupabase,
  upsertBeverageItemInSupabase,
} from "../services/beverageService";
import {
  deleteFreezerItemInSupabase,
  upsertFreezerItemInSupabase,
} from "../services/freezerService";
import {
  isNavigatorOnline,
  type OfflineMutation,
} from "./offlineQueue";
import {
  addListItem,
  deleteListItem,
  deleteListItemsBulk,
  deleteStockItemById,
  deleteStockItemsBulk,
  recordStockMovement,
  setStockItemInShoppingList,
  toggleListItemPurchased,
  toggleListItemUrgent,
  updateListItemMarca,
  updateListItemName,
  updateListItemPackSize,
  updateListItemPrice,
  updateListItemQuantity,
  updateListItemUnitPrice,
  updateListItemValidityDate,
  upsertStockItem,
} from "./webData";

const throwSyncFailure = (entityLabel: string): never => {
  if (!isNavigatorOnline()) {
    throw new Error(`NetworkError: dispositivo offline ao sincronizar ${entityLabel}.`);
  }
  throw new Error(`Falha ao sincronizar ${entityLabel} com o servidor.`);
};

/**
 * Executa uma mutação offline persistida contra os serviços remotos do Supabase.
 *
 * @param mutation - Registro da fila offline em ordem de execução
 */
export const executeOfflineMutation = async (mutation: OfflineMutation): Promise<void> => {
  switch (mutation.type) {
    case "list.addItem": {
      const payload = mutation.payload as OfflineMutation<"list.addItem">["payload"];
      await addListItem(payload);
      return;
    }
    case "list.togglePurchased": {
      const payload = mutation.payload as OfflineMutation<"list.togglePurchased">["payload"];
      await toggleListItemPurchased(payload.itemId, payload.purchased);
      return;
    }
    case "list.toggleUrgent": {
      const payload = mutation.payload as OfflineMutation<"list.toggleUrgent">["payload"];
      await toggleListItemUrgent(payload.itemId, payload.urgente);
      return;
    }
    case "list.updateQuantity": {
      const payload = mutation.payload as OfflineMutation<"list.updateQuantity">["payload"];
      await updateListItemQuantity(payload.itemId, payload.quantity);
      return;
    }
    case "list.updatePrice": {
      const payload = mutation.payload as OfflineMutation<"list.updatePrice">["payload"];
      await updateListItemPrice(payload.itemId, payload.price);
      return;
    }
    case "list.updateUnitPrice": {
      const payload = mutation.payload as OfflineMutation<"list.updateUnitPrice">["payload"];
      await updateListItemUnitPrice(payload.itemId, payload.unitPrice, payload.quantityNum);
      return;
    }
    case "list.updateName": {
      const payload = mutation.payload as OfflineMutation<"list.updateName">["payload"];
      await updateListItemName(payload.itemId, payload.nome);
      return;
    }
    case "list.updateMarca": {
      const payload = mutation.payload as OfflineMutation<"list.updateMarca">["payload"];
      await updateListItemMarca(payload.itemId, payload.marca);
      return;
    }
    case "list.updateValidityDate": {
      const payload = mutation.payload as OfflineMutation<"list.updateValidityDate">["payload"];
      await updateListItemValidityDate(
        payload.itemId,
        payload.validityDate,
        payload.naoAplicaValidade,
      );
      return;
    }
    case "list.updatePackSize": {
      const payload = mutation.payload as OfflineMutation<"list.updatePackSize">["payload"];
      await updateListItemPackSize(
        payload.itemId,
        payload.packLabel,
        payload.packSize,
        payload.packUnit,
      );
      return;
    }
    case "list.deleteItem": {
      const payload = mutation.payload as OfflineMutation<"list.deleteItem">["payload"];
      await deleteListItem(payload.itemId);
      return;
    }
    case "list.deleteItemsBulk": {
      const payload = mutation.payload as OfflineMutation<"list.deleteItemsBulk">["payload"];
      await deleteListItemsBulk(payload.itemIds);
      return;
    }
    case "stock.upsertItem": {
      const payload = mutation.payload as OfflineMutation<"stock.upsertItem">["payload"];
      await upsertStockItem(payload);
      return;
    }
    case "stock.recordMovement": {
      const payload = mutation.payload as OfflineMutation<"stock.recordMovement">["payload"];
      await recordStockMovement({
        itemId: payload.itemId,
        tipo: payload.tipo,
        quantidade: payload.quantidade,
        observacao: payload.observacao,
        createdBy: payload.createdBy,
      });
      return;
    }
    case "stock.toggleInShoppingList": {
      const payload = mutation.payload as OfflineMutation<"stock.toggleInShoppingList">["payload"];
      await setStockItemInShoppingList(payload.itemId, payload.include);
      return;
    }
    case "stock.removeItem": {
      const payload = mutation.payload as OfflineMutation<"stock.removeItem">["payload"];
      await deleteStockItemById(payload.itemId);
      return;
    }
    case "stock.removeItemsBulk": {
      const payload = mutation.payload as OfflineMutation<"stock.removeItemsBulk">["payload"];
      await deleteStockItemsBulk(payload.itemIds);
      return;
    }
    case "freezer.upsertItem": {
      const payload = mutation.payload as OfflineMutation<"freezer.upsertItem">["payload"];
      const synced = await upsertFreezerItemInSupabase(payload.item);
      if (!synced) {
        throwSyncFailure("item do freezer");
      }
      return;
    }
    case "freezer.deleteItem": {
      const payload = mutation.payload as OfflineMutation<"freezer.deleteItem">["payload"];
      const deleted = await deleteFreezerItemInSupabase(payload.itemId);
      if (!deleted) {
        throwSyncFailure("exclusão do freezer");
      }
      return;
    }
    case "beverage.upsertItem": {
      const payload = mutation.payload as OfflineMutation<"beverage.upsertItem">["payload"];
      const synced = await upsertBeverageItemInSupabase(payload.item);
      if (!synced) {
        throwSyncFailure("bebida da adega");
      }
      return;
    }
    case "beverage.deleteItem": {
      const payload = mutation.payload as OfflineMutation<"beverage.deleteItem">["payload"];
      const deleted = await deleteBeverageItemInSupabase(payload.itemId);
      if (!deleted) {
        throwSyncFailure("exclusão da adega");
      }
      return;
    }
  }
};
