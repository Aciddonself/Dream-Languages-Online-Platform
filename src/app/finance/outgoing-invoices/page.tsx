import { PortalShell } from "@/components/portal-shell";
import { FinanceOutgoingInvoiceForm } from "@/components/finance-outgoing-invoice-form";
import { requireRole } from "@/lib/rbac";
import { PORTAL_NAVS } from "@/lib/portal-nav";

export default async function OutgoingInvoicePage() {
  const user = await requireRole(["admin", "super_admin", "finance"]);
  return <PortalShell title="Outgoing payments" nav={PORTAL_NAVS[user.role]}><h1 className="display-font mb-2 text-3xl font-bold">Outgoing payments and receipts</h1><p className="mb-5 text-sm opacity-70">Record payments made by DLA and download a stamped receipt with the payee’s information.</p><FinanceOutgoingInvoiceForm /></PortalShell>;
}
