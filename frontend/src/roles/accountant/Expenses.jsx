import DataPage from "../../components/DataPage";
import { DOCS } from "../../config/documents";
import { expenseColumns, expenseFields } from "../../config/schemas";

export default function Expenses() {
  return <DataPage docBuilder={DOCS.expense_voucher} module="accounts" title="Expenses" single="expense" createLabel="Record expense" empty="No expenses recorded yet."
    columns={expenseColumns} fields={expenseFields} defaults={{ paid_from_wallet: "yes" }} />;
}
