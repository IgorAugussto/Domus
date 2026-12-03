import { RangeFilters, useRangeFilters } from "./RangeFilters";
import { normalizeMoney } from "../service/financialAccountService";
import { ForeignInvestments } from "./ForeignInvestments";
// src/components/InvestmentsPage.tsx
import React, { useState, useEffect } from "react";
import { Button } from "../ui-components/button";
import { Input } from "../ui-components/input";
import { Label } from "../ui-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui-components/select";
import { Textarea } from "../ui-components/textArea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../ui-components/card";
import { Plus, TrendingUp } from "lucide-react";
import { investmentService } from "../service/investmentService";
import type { Investment } from "../service/investmentService";
import { EditEntityModal } from "./EditEntityModal";
import { DeleteConfirmModal } from "../components/DeleteConfirmModal";
import { FeedbackToast } from "./FeedbackToast";
import { investmentTypeLabels } from "../utils/labels/investmentTypeLabels";
import { investmentDescriptionLabel } from "../utils/labels/investmentDescriptionLabel";

export default function InvestmentsPage() {
  const rangeFilters=useRangeFilters();
  const [region, setRegion] = useState<"brasil" | "exterior">("brasil");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [endDate, setEndDate] = useState("");
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [investmentLoading, setInvestmentLoading] = useState(true);
  const [investmentError, setInvestmentError] = useState(false);
  const [selectedInvestment, setSelectedInvestment] =
    useState<Investment | null>(null);
  const [editingInvestment, setEditingInvestment] = useState<Investment | null>(
    null,
  );
  const [showEdit, setShowEdit] = useState(false);
  const [deletingInvestment, setDeletingInvestment] =
    useState<Investment | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    loadInvestment();
  }, []);

  useEffect(() => {
    if (!toast) return;

    const timer = setTimeout(() => {
      setToast(null);
    }, 3000);

    return () => clearTimeout(timer);
  }, [toast]);

  const loadInvestment = async () => {
    try {
      const data = await investmentService.getAll();
      setInvestments(data);
      setInvestmentError(false);
    } catch (err) {
      setInvestmentError(true);
      console.error("Erro ao carregar investimentos:", err);
    } finally {
      setInvestmentLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedAmount = normalizeMoney(amount);
    const normalizedRate = expectedReturn.trim().replace(",", ".");
    if (
      normalizedAmount === null ||
      Number(normalizedAmount) <= 0 ||
      !type ||
      !/^-?\d+(?:\.\d+)?$/.test(normalizedRate) ||
      !Number.isFinite(Number(normalizedRate)) ||
      !startDate ||
      !endDate ||
      endDate < startDate
    ) {
      setToast({
        message: "Confira o valor, a taxa e as datas do investimento.",
        type: "error",
      });
      return;
    }

    try {
      await investmentService.create({
        description: description || `${type}`,
        amount: Number(normalizedAmount),
        startDate,
        endDate,
        type,
        expectedReturn: Number(normalizedRate),
      });

      await loadInvestment();

      setToast({
        message: "Investimento salvo com sucesso",
        type: "success",
      });

      // limpa o formulário (apenas visualmente)
      setAmount("");
      setType("");
      setExpectedReturn("");
      setDescription("");
      setStartDate(new Date().toISOString().split("T")[0]);
      setEndDate("");
    } catch (err) {
      console.error("Erro ao salvar investimento:", err);
      setToast({
        message: "Preencha todos os campos",
        type: "error",
      });
    }
  };

  const handleDeleteInvestment = async () => {
    if (!selectedInvestment) return;

    try {
      await investmentService.delete(Number(selectedInvestment.id));
      await loadInvestment();
      setShowDelete(false);
    } catch (error) {
      console.error("Erro ao deletar income:", error);
      alert("Erro ao excluir investimento.");
    }
  };

  const handleEditInvestment = async (data: Record<string, unknown>) => {
    if (!editingInvestment) return;

    try {
      await investmentService.update(Number(editingInvestment.id), data);
      await loadInvestment();
      setShowEdit(false);
      setEditingInvestment(null);
    } catch (error) {
      console.error("Erro ao editar income:", error);
      alert("Erro ao editar investimento.");
    }
  };

  return (
    <div className="space-y-6">
      {/* TÍTULO */}
      <div className="flex items-center gap-2">
        <div
          className="p-2 rounded-lg"
          style={{ backgroundColor: "var(--financial-investment-light)" }}
        >
          <TrendingUp
            className="h-6 w-6"
            style={{ color: "var(--financial-investment)" }}
          />
        </div>
        <h1
          className="text-3xl font-bold"
          style={{ color: "var(--financial-investment)" }}
        >
          Investimentos
        </h1>
      </div>

      <p className="text-sm text-muted-foreground">
        Acompanhe o que você cadastrou no Brasil e no exterior. Valores
        informados manualmente podem precisar de atualização.
      </p>
      <div
        className="flex flex-wrap gap-2"
        aria-label="Região dos investimentos"
      >
        <Button
          type="button"
          variant={region === "brasil" ? "default" : "outline"}
          aria-pressed={region === "brasil"}
          onClick={() => setRegion("brasil")}
        >
          Brasil
        </Button>
        <Button
          type="button"
          variant={region === "exterior" ? "default" : "outline"}
          aria-pressed={region === "exterior"}
          onClick={() => setRegion("exterior")}
        >
          Exterior e dólar
        </Button>
      </div>
      {region === "exterior" ? (
        <ForeignInvestments />
      ) : (
        <>
          <Card>
            <CardContent className="pt-5">
              <p className="text-sm text-muted-foreground">
                Valores cadastrados no Brasil
              </p>
              <p className="text-xl font-bold">
                {investmentLoading
                  ? "Carregando..."
                  : investmentError
                    ? "Indisponível"
                    : investments
                        .reduce((sum, item) => sum + item.value, 0)
                        .toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
              </p>
              <p className="text-xs text-muted-foreground">
                Soma dos valores registrados; não é necessariamente o saldo
                atualizado.
              </p>
            </CardContent>
          </Card>
          <details className="space-y-3">
            <summary
              className="cursor-pointer font-semibold"
              style={{ color: "var(--financial-trust)" }}
            >
              Adicionar investimento no Brasil
            </summary>
            {/* FORMULÁRIO */}
            <Card
              style={{
                background: "var(--card)",
                borderColor: "var(--financial-investment)",
                color: "var(--card-foreground)",
              }}
            >
              <CardHeader
                style={{ background: "var(--financial-investment-light)" }}
              >
                <CardTitle
                  className="flex items-center gap-2"
                  style={{ color: "var(--financial-investment)" }}
                >
                  <Plus className="h-5 w-5" />
                  Novo Investimento
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="amount">Valor</Label>
                      <Input
                        id="amount"
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        onWheel={(e) => e.currentTarget.blur()}
                        required
                        style={{ borderColor: "var(--border)" }}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="Date">Data</Label>
                      <Input
                        id="startDate"
                        type="Date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        required
                        style={{ borderColor: "var(--border)" }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="type">Tipo de Investimento</Label>
                      <Select value={type} onValueChange={setType} required>
                        <SelectTrigger
                          className="select-trigger"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <SelectValue placeholder="Selecione o tipo" />
                        </SelectTrigger>
                        <SelectContent className="select-content">
                          <SelectItem className="select-item" value="Stocks">
                            Ações
                          </SelectItem>
                          <SelectItem className="select-item" value="Bonds">
                            Renda Fixa
                          </SelectItem>
                          <SelectItem
                            className="select-item"
                            value="Real Estate"
                          >
                            Imóveis
                          </SelectItem>
                          <SelectItem className="select-item" value="Crypto">
                            Criptomoedas
                          </SelectItem>
                          <SelectItem
                            className="select-item"
                            value="Mutual Funds"
                          >
                            Fundos de Investimento
                          </SelectItem>
                          <SelectItem className="select-item" value="ETF">
                            ETF
                          </SelectItem>
                          <SelectItem className="select-item" value="Savings">
                            Poupança
                          </SelectItem>
                          <SelectItem className="select-item" value="Other">
                            Outros
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="expectedReturn">
                        Rentabilidade esperada ao ano (%)
                      </Label>
                      <Input
                        id="expectedReturn"
                        type="number"
                        step="0.1"
                        placeholder="5.7"
                        value={expectedReturn}
                        onChange={(e) => setExpectedReturn(e.target.value)}
                        required
                        style={{ borderColor: "var(--border)" }}
                      />
                      <p className="text-xs text-muted-foreground">
                        É uma estimativa usada na projeção, não um ganho
                        garantido. Informe apenas se conhecer a taxa.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="endDate">Data final da projeção</Label>
                      <Input
                        id="endDate"
                        type="Date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        required
                        style={{ borderColor: "var(--border)" }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Descrição (opcional)</Label>
                    <Textarea
                      id="description"
                      placeholder="Detalhes sobre este investimento"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      style={{ borderColor: "var(--border)" }}
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    style={{
                      background: "var(--financial-investment)",
                      color: "white",
                    }}
                  >
                    Adicionar Investimento
                  </Button>
                </form>
              </CardContent>
            </Card>
          </details>

          {/* LISTA DE INVESTIMENTOS */}
          <Card
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <CardHeader>
              <CardTitle style={{ color: "var(--card-foreground)" }}>
                Investimentos cadastrados
              </CardTitle>
            </CardHeader>
            <CardContent><RangeFilters filters={rangeFilters} />{investments.length>0 && !investments.some(item=>rangeFilters.matches(item.startDate,item.value)) && <p className="text-sm text-muted-foreground">Nenhum investimento corresponde aos filtros.</p>}
              {investmentLoading ? (
                <p>Carregando investimentos...</p>
              ) : investmentError ? (
                <p role="status">Não foi possível carregar os investimentos.</p>
              ) : investments.length === 0 ? (
                <p
                  className="text-center py-4"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Nenhum investimento cadastrado ainda.
                </p>
              ) : (
                <ul className="space-y-3">
                  {investments.filter(item=>rangeFilters.matches(item.startDate,item.value)).map((inc) => (
                    <li
                      key={inc.id}
                      className="p-3 rounded-lg border"
                      style={{
                        borderColor: "var(--border)",
                        background: "var(--card)",
                      }}
                    >
                      <div className="flex justify-between items-center">
                        <div>
                          <span>
                            {inc.description && inc.description.trim() !== ""
                              ? (investmentDescriptionLabel[inc.description] ??
                                inc.description)
                              : (investmentTypeLabels[inc.typeInvestments] ??
                                inc.typeInvestments)}
                            {" - "}
                            {inc.expectedReturn}%
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <strong style={{ color: "var(--financial-income)" }}>
                            {inc.value.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                          </strong>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingInvestment(inc);
                              setShowEdit(true);
                            }}
                            className="hover:opacity-70 cursor-pointer"
                            title="Editar investimento"
                          >
                            ✏️
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setDeletingInvestment(inc);
                              setSelectedInvestment(inc);
                              setShowDelete(true);
                            }}
                            className="hover:opacity-70 cursor-pointer"
                            title="Excluir investimento"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {inc.startDate}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* MODAL EDIT */}
      {editingInvestment && (
        <EditEntityModal
          open={showEdit}
          title="Editar investimento"
          initialData={editingInvestment as unknown as Record<string, unknown>}
          onSave={handleEditInvestment}
          onCancel={() => setShowEdit(false)}
          showFieldsInvestments
        />
      )}

      {/* MODAL DELETE */}
      {deletingInvestment && (
        <DeleteConfirmModal
          open={showDelete}
          title="Excluir investimento?"
          description="Esta ação não pode ser desfeita. Este investimento será removido permanentemente."
          onConfirm={handleDeleteInvestment}
          onCancel={() => {
            setShowDelete(false);
            setDeletingInvestment(null);
            setSelectedInvestment(null);
          }}
        />
      )}

      {toast && (
        <FeedbackToast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
