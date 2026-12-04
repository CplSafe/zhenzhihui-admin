import { useEffect, useState } from "react";
import { Alert, Button, Input, Modal, Space, Table } from "antd";
import { usePermission } from "@/hooks/usePermission";
import { http } from "@/api/client";

type Invoice = {
  id: number;
  order_id: number;
  user_id: number;
  name: string;
  tax_id: string;
  amount_cents: number;
  status: string;
  number: string;
};
export function InvoiceApplications() {
  const canIssue = usePermission().has("admin.invoices.issue");
  const [rows, setRows] = useState<Invoice[]>([]);
  const [selected, select] = useState<Invoice | null>(null);
  const [number, setNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [version, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    http
      .get<Invoice[]>("/admin/invoices?offset=" + page * 100)
      .then((r) => {
        if (live) setRows(r);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [page, version]);
  async function issue() {
    if (!file || !selected || !number.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("PDF 文件超过 5 MB");
      const encoded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error("文件读取失败"));
        reader.readAsDataURL(file);
      });
      await http.post("/admin/invoices/" + selected.id + "/issue", {
        number,
        pdf: encoded,
      });
      select(null);
      reload((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && <Alert type="error" message={error} />}
      <Table
        rowKey="id"
        dataSource={rows}
        pagination={false}
        columns={[
          { title: "申请号", dataIndex: "id" },
          { title: "订单号", dataIndex: "order_id" },
          { title: "付款人 ID", dataIndex: "user_id" },
          { title: "抬头", dataIndex: "name" },
          { title: "税号", dataIndex: "tax_id" },
          {
            title: "实付金额",
            render: (_, r) => "¥" + (r.amount_cents / 100).toFixed(2),
          },
          { title: "发票号码", dataIndex: "number" },
          {
            title: "附件",
            render: (_, r) => canIssue && r.status === "issued"
              ? <a href={`${import.meta.env.VITE_API_BASE_URL || "/api/v1"}/admin/invoices/${r.id}/file`} target="_blank" rel="noopener noreferrer">查看 PDF</a>
              : "—",
          },
          {
            title: "状态",
            render: (_, r) =>
              r.status === "issued" ? (
                "已回传"
              ) : !canIssue ? (
                "待开票"
              ) : (
                <Button
                  onClick={() => {
                    select(r);
                    setFile(null);
                    setNumber("");
                    setError("");
                  }}
                >
                  回传发票
                </Button>
              ),
          },
        ]}
      />
      <Space>
        <Button disabled={!page} onClick={() => setPage(page - 1)}>
          上一页
        </Button>
        <Button disabled={rows.length < 100} onClick={() => setPage(page + 1)}>
          下一页
        </Button>
      </Space>
      <Modal
        title={"回传发票 · 订单 #" + selected?.order_id}
        open={!!selected}
        onCancel={() => {
          if (!busy) select(null);
        }}
        onOk={issue}
        confirmLoading={busy}
        okButtonProps={{ disabled: !file || !number.trim() }}
        destroyOnHidden
      >
        <Space direction="vertical">
          <Input
            aria-label="发票号码"
            placeholder="发票号码"
            maxLength={64}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <input
            aria-label="发票 PDF"
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {error && <Alert type="error" message={error} />}
        </Space>
      </Modal>
    </>
  );
}
