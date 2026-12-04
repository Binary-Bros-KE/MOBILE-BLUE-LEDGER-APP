"use client";
import { api } from "@/lib/api";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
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
  const { profiles } = useOrderApprovals();
  return (
    <AfterSalesPanel
      api={afterSalesApi}
      canCreate={canCreate}
      canEdit={canEdit}
      individualFields={hasProfileFeature(profiles, "afterSalesIndividual")}
    />
  );
}
