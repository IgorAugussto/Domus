import { RangeFilters, useRangeFilters } from "@/components/RangeFilters";
import { normalizeMoney } from "../../services/financialAccountService";
import { ForeignInvestments } from "../../components/ForeignInvestments";
import { useState, useEffect } from "react";
import { View, Text, FlatList, Pressable, ScrollView } from "react-native";
import dayjs from "dayjs";
import { Ionicons } from "@expo/vector-icons";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/TextArea";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { EditEntityModal } from "@/components/EditEntityModal";
import { DeleteConfirmModal } from "@/components/DeleteConfirmModal";
import { FeedbackToast } from "@/components/FeedbackToast";
import {
  investmentService,
  type Investment,
} from "@/services/investmentService";
import { investmentTypeLabels } from "@/utils/labels/investmentTypeLabels";
import { investmentDescriptionLabel } from "@/utils/labels/investmentDescriptionLabel";

const TYPE_OPTIONS = [
  { label: "Ações", value: "Stocks" },
  { label: "Renda Fixa", value: "Bonds" },
  { label: "Imóveis", value: "Real Estate" },
  { label: "Criptomoedas", value: "Crypto" },
  { label: "Fundos de Investimento", value: "Mutual Funds" },
  { label: "ETF", value: "ETF" },
  { label: "Poupança", value: "Savings" },
  { label: "Outros", value: "Other" },
];

export default function InvestmentsScreen() {
  const rangeFilters=useRangeFilters();
  const [region, setRegion] = useState<"brasil" | "exterior">("brasil");
  const [showAdd, setShowAdd] = useState(false);
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(dayjs().format("YYYY-MM-DD"));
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
    loadInvestments();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadInvestments = async () => {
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

  const handleSubmit = async () => {
    const normalizedAmount = normalizeMoney(amount);
    const normalizedRate = expectedReturn.trim().replace(",", ".");
    const validDate = (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      dayjs(value).isValid() &&
      dayjs(value).format("YYYY-MM-DD") === value;
    if (
      normalizedAmount === null ||
      Number(normalizedAmount) <= 0 ||
      !type ||
      !/^-?\d+(?:\.\d+)?$/.test(normalizedRate) ||
      !Number.isFinite(Number(normalizedRate)) ||
      !validDate(startDate) ||
      !validDate(endDate) ||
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
        description: description || type,
        amount: Number(normalizedAmount),
        startDate,
        endDate,
        type,
        expectedReturn: Number(normalizedRate),
      });

      await loadInvestments();
      setToast({ message: "Investimento salvo com sucesso", type: "success" });

      setAmount("");
      setType("");
      setExpectedReturn("");
      setDescription("");
      setStartDate(dayjs().format("YYYY-MM-DD"));
      setEndDate("");
    } catch (err) {
      console.error("Erro ao salvar investimento:", err);
      setToast({
        message: "Erro ao salvar investimento. Tente novamente.",
        type: "error",
      });
    }
  };

  const handleDeleteInvestment = async () => {
    if (!selectedInvestment) return;
    try {
      await investmentService.delete(Number(selectedInvestment.id));
      await loadInvestments();
      setShowDelete(false);
    } catch (error) {
      console.error("Erro ao deletar investment:", error);
      setToast({ message: "Erro ao deletar investimento.", type: "error" });
    }
  };

  const handleEditInvestment = async (data: Record<string, unknown>) => {
    if (!editingInvestment) return;
    try {
      await investmentService.update(Number(editingInvestment.id), data);
      await loadInvestments();
      setShowEdit(false);
      setEditingInvestment(null);
    } catch (error) {
      console.error("Erro ao editar investment:", error);
      setToast({ message: "Erro ao editar investimento.", type: "error" });
    }
  };

  return (
    <View className="flex-1 bg-white dark:bg-slate-900">
      <ScrollView
        contentContainerClassName="gap-4 p-4 pb-28"
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          title="Investimentos"
          subtitle="Organize sua carteira e projeções"
          icon="trending-up"
          color="#f59e0b"
          backgroundClassName="bg-financial-investmentLight dark:bg-financial-investmentLightDark"
        />

        <Text className="text-sm text-mutedForeground dark:text-mutedForegroundDark">
          Acompanhe o que você cadastrou no Brasil e no exterior. Valores
          manuais podem precisar de atualização.
        </Text>
        <View className="flex-row gap-2">
          <Button
            className="flex-1"
            variant={region === "brasil" ? "default" : "outline"}
            onPress={() => setRegion("brasil")}
          >
            Brasil
          </Button>
          <Button
            className="flex-1"
            variant={region === "exterior" ? "default" : "outline"}
            onPress={() => setRegion("exterior")}
          >
            Exterior e dólar
          </Button>
        </View>
        {region === "exterior" ? (
          <ForeignInvestments />
        ) : (
          <>
            <Card>
              <CardContent className="gap-1 pt-4">
                <Text className="text-sm text-mutedForeground dark:text-mutedForegroundDark">
                  Valores cadastrados no Brasil
                </Text>
                <Text className="text-xl font-bold text-cardForeground dark:text-cardForegroundDark">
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
                </Text>
                <Text className="text-xs text-mutedForeground dark:text-mutedForegroundDark">
                  Soma dos valores registrados; não é necessariamente o saldo
                  atualizado.
                </Text>
              </CardContent>
            </Card>
            <Button variant="outline" onPress={() => setShowAdd(!showAdd)}>
              {showAdd ? "Fechar cadastro" : "Adicionar investimento no Brasil"}
            </Button>
            {showAdd && (
              <Card>
                <CardHeader>
                  <CardTitle>Novo Investimento</CardTitle>
                </CardHeader>
                <CardContent className="gap-4">
                  <View>
                    <Label>Valor</Label>
                    <Input
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      value={amount}
                      onChangeText={setAmount}
                    />
                  </View>

                  <View>
                    <Label>Data de Início (AAAA-MM-DD)</Label>
                    <Input
                      value={startDate}
                      onChangeText={setStartDate}
                      placeholder="2026-01-31"
                    />
                  </View>

                  <View>
                    <Label>Tipo de Investimento</Label>
                    <Select
                      value={type}
                      onValueChange={setType}
                      options={TYPE_OPTIONS}
                      placeholder="Selecione o tipo"
                    />
                  </View>

                  <View>
                    <Label>Rentabilidade esperada ao ano (%)</Label>
                    <Input
                      keyboardType="decimal-pad"
                      placeholder="5.7"
                      value={expectedReturn}
                      onChangeText={setExpectedReturn}
                    />
                    <Text className="mt-1 text-xs text-mutedForeground dark:text-mutedForegroundDark">
                      É uma estimativa, não um ganho garantido. Informe apenas
                      se conhecer a taxa.
                    </Text>
                  </View>

                  <View>
                    <Label>Data final da projeção (AAAA-MM-DD)</Label>
                    <Input
                      value={endDate}
                      onChangeText={setEndDate}
                      placeholder="2026-12-31"
                    />
                  </View>

                  <View>
                    <Label>Descrição (opcional)</Label>
                    <Textarea
                      placeholder="Detalhes sobre este investimento"
                      value={description}
                      onChangeText={setDescription}
                    />
                  </View>

                  <Button
                    onPress={handleSubmit}
                    disabled={!amount || !type || !expectedReturn}
                    className="bg-financial-investment dark:bg-financial-investmentDark"
                  >
                    Adicionar Investimento
                  </Button>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>Investimentos Recentes</CardTitle>
              </CardHeader>
              <CardContent><RangeFilters filters={rangeFilters} />{investments.length>0 && !investments.some(item=>rangeFilters.matches(item.startDate,item.value)) && <Text className="text-slate-600 dark:text-slate-300">Nenhum investimento corresponde aos filtros.</Text>}
                {investmentLoading ? (
                  <Text className="text-cardForeground dark:text-cardForegroundDark">
                    Carregando investimentos...
                  </Text>
                ) : investmentError ? (
                  <Text className="text-cardForeground dark:text-cardForegroundDark">
                    Não foi possível carregar os investimentos.
                  </Text>
                ) : investments.length === 0 ? (
                  <Text className="text-center py-4 text-mutedForeground dark:text-mutedForegroundDark">
                    Nenhum investimento cadastrado ainda
                  </Text>
                ) : (
                  <FlatList
                    data={investments.filter(item=>rangeFilters.matches(item.startDate,item.value))}
                    keyExtractor={(item) => String(item.id)}
                    scrollEnabled={false}
                    ItemSeparatorComponent={() => <View className="h-3" />}
                    renderItem={({ item }) => (
                      <View className="p-3 rounded-lg border border-border dark:border-borderDark">
                        <View className="flex-row justify-between items-center">
                          <View className="flex-1 pr-2">
                            <Text className="text-cardForeground dark:text-cardForegroundDark">
                              {item.description &&
                              item.description.trim() !== ""
                                ? (investmentDescriptionLabel[
                                    item.description
                                  ] ?? item.description)
                                : (investmentTypeLabels[item.typeInvestments] ??
                                  item.typeInvestments)}
                              {" - "}
                              {item.expectedReturn}%
                            </Text>
                          </View>

                          <View className="flex-row items-center gap-4">
                            <Text className="font-bold text-financial-investment dark:text-financial-investmentDark">
                              {item.value.toLocaleString("pt-BR", {
                                style: "currency",
                                currency: "BRL",
                              })}
                            </Text>

                            <Pressable
                              onPress={() => {
                                setEditingInvestment(item);
                                setShowEdit(true);
                              }}
                            >
                              <Ionicons
                                name="create-outline"
                                size={20}
                                color="#3b82f6"
                              />
                            </Pressable>

                            <Pressable
                              onPress={() => {
                                setDeletingInvestment(item);
                                setSelectedInvestment(item);
                                setShowDelete(true);
                              }}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={20}
                                color="#ef4444"
                              />
                            </Pressable>
                          </View>
                        </View>
                        {item.startDate && (
                          <Text className="text-xs mt-1 text-mutedForeground dark:text-mutedForegroundDark">
                            {item.startDate}
                          </Text>
                        )}
                      </View>
                    )}
                  />
                )}
              </CardContent>
            </Card>
          </>
        )}
      </ScrollView>

      {editingInvestment && (
        <EditEntityModal
          open={showEdit}
          title="Editar investimento"
          initialData={editingInvestment as unknown as Record<string, unknown>}
          showFieldsInvestments
          onSave={handleEditInvestment}
          onCancel={() => {
            setShowEdit(false);
            setEditingInvestment(null);
          }}
        />
      )}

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
    </View>
  );
}
