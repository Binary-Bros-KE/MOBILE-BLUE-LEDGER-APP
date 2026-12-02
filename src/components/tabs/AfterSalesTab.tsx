"use client";
import { api } from "@/lib/api";
import { AfterSalesPanel, type AfterSalesApi } from "../AfterSalesPanel";
const afterSalesApi: AfterSalesApi = {
  list: api.listAfterSales,
  lookups: api.afterSalesLookups,
  create: api.createAfterSales,
  update: api.updateAfterSales,
  advance: api.advanceAfterSales,
};
export function AfterSalesTab({
  canCreate,
  canEdit,
}: {
  canCreate: boolean;
  canEdit: boolean;
}) {
  return (
    <AfterSalesPanel
      api={afterSalesApi}
      canCreate={canCreate}
      canEdit={canEdit}
    />
  );
}
