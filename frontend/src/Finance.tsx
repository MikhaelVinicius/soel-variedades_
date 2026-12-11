import { useState } from 'react';
import { movementLabel } from './stockMovements';
import { api, cents, money, methods, methodName, today, type Row } from './api';
import { Heading, Panel, Kpi, Table, col, cashCol, dateCol, Field, Form, Modal, useData, str, nullable, optNum, ErrorText } from './ui';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell } from 'recharts';

const methodCol = {
    key: 'method',
    label: 'Forma',
    render: (r: Row) => r.method ? methodName(r.method) : '—'
};

const colors = [
    '#f58220', '#f9c815', '#59b95c',
    '#2996e9', '#9265d7', '#a8a8b0'
];

function localDay(v: string) {
    return new Date(v).toLocaleDateString('sv-SE', {
        timeZone: 'America/Recife'
    });
}

function periodStart() {
    return today().slice(0, 8) + '01';
}

function Result({ r }: { r: Row }) {
    const incomplete =
        (r.unknown_cost || 0) +
        (r.unknown_return_cost || 0) +
        (r.unknown_fees || 0) > 0;

    return (
        <Kpi
            title="Resultado estimado"
            tone="green"
            value={incomplete ? 'Incompleto' : money(
                (r.sales || 0) -
                (r.returns || 0) -
                (r.known_cost || 0) +
                (r.returned_cost || 0) -
                (r.expenses || 0) -
                (r.fees || 0)
            )}
        >
            {incomplete
                ? 'Existem custos ou taxas não informados.'
                : 'Vendas menos devoluções, CMV, despesas e taxas informadas.'}
        </Kpi>
    );
}

export function Dashboard({ admin, go }: {
    admin: boolean;
    go: (page: string) => void;
}) {
    const [from, setFrom] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() - 6);
        return d.toLocaleDateString('sv-SE', {
            timeZone: 'America/Recife'
        });
    });

    const [to, setTo] = useState(today());

    const r = useData<Row>(
        admin ? `/api/admin/report?from=${from}&to=${to}` : '/api/cash',
        {}
    );

    const cash = useData<Row>('/api/cash', {});
    const alerts = useData<Row[]>(
        admin ? '/api/admin/alerts' : '/api/stock',
        []
    );

    const x = r.data;

    return (
        <>
            <Heading
                title="Visão Geral"
                subtitle="Acompanhe vendas, estoque e financeiro da loja."
                actions={
                    <button onClick={() => go('Vendas')}>
                        + Nova venda
                    </button>
                }
            />

            {admin ? (
                <>
                    <div className="inline">
                        <Field label="De">
                            <input type="date" value={from}
                                onChange={e => setFrom(e.target.value)} />
                        </Field>

                        <Field label="Até">
                            <input type="date" value={to}
                                onChange={e => setTo(e.target.value)} />
                        </Field>
                    </div>

                    <ErrorText error={r.error} />

                    <div className="kpis">
                        <Kpi title="Faturamento" value={money(x.sales || 0)} />
                        <Kpi title="Vendas realizadas" tone="green" value={x.count || 0} />
                        <Kpi title="Produtos com estoque baixo" tone="amber" value={x.low?.length || 0} />
                        <Kpi title="Saldo físico do caixa" tone="blue"
                            value={cash.data.open
                                ? money(cash.data.session.live_expected)
                                : 'Fechado'} />
                    </div>

                    <div className="chart-grid">
                        <Panel title="Desempenho de vendas">
                            <div className="chart">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={x.daily || []}>
                                        <CartesianGrid stroke="#eceef0" vertical={false} />
                                        <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} />
                                        <YAxis tickFormatter={(v: number) => `R$ ${v / 100}`} />
                                        <Tooltip formatter={(v: any) => money(v)} />
                                        <Area type="monotone" dataKey="total"
                                            stroke="#f58220" fill="#ffe4c3" strokeWidth={3} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>

                        <Panel title="Vendas por categoria">
                            <div className="chart">
                                <ResponsiveContainer>
                                    <PieChart>
                                        <Pie
                                            data={x.categories || []}
                                            nameKey="category"
                                            dataKey="amount"
                                            innerRadius="54%"
                                            outerRadius="82%"
                                        >
                                            {(x.categories || []).map((_: Row, i: number) => (
                                                <Cell key={i} fill={colors[i % colors.length]} />
                                            ))}
                                        </Pie>
                                        <Tooltip formatter={(v: any) => money(v)} />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>

                            <div className="legend">
                                {(x.categories || []).map((p: Row, i: number) => (
                                    <span key={p.category}>
                                        <i style={{ background: colors[i % colors.length] }} />
                                        {' '}{p.category}: {money(p.amount)}
                                    </span>
                                ))}
                            </div>
                        </Panel>
                    </div>

                    <div className="two">
                        <Panel title="Vendas recentes">
                            <Table rows={x.recent || []} columns={[
                                col('id', 'Venda'),
                                dateCol('completed_at', 'Data'),
                                cashCol('total', 'Valor')
                            ]} />
                        </Panel>

                        <Panel title="Produtos com estoque baixo">
                            <Table rows={x.low || []} columns={[
                                col('name', 'Produto'),
                                col('stock', 'Atual'),
                                col('minimum', 'Mínimo')
                            ]} />
                        </Panel>
                    </div>

                    <Panel title="Próximos vencimentos">
                        <Table rows={alerts.data} columns={[
                            col('description', 'Conta'),
                            dateCol('due', 'Vencimento'),
                            cashCol('amount', 'Valor')
                        ]} />
                    </Panel>
                </>
            ) : (
                <Panel title="Operação">
                    <p>{cash.data.open ? 'Caixa aberto' : 'Abra o caixa para vender.'}</p>
                    <button onClick={() => go('Caixa')}>Controle do caixa</button>
                </Panel>
            )}
        </>
    );
}

export function Cash() {
    const c = useData<Row>('/api/cash', {});
    const history = useData<Row[]>('/api/cash/history', []);
    const [summary, setSummary] = useState<Row | null>(null);
    const [tab, setTab] = useState('Caixa atual');
    const [err, setErr] = useState('');

    const s = c.data.session;

    async function refresh() {
        await c.refresh();
        await history.refresh();
    }

    return (
        <>
            <Heading title="Caixa"
                subtitle="Abertura, movimentações, conferência e fechamento." />

            <div className="tabs">
                {['Caixa atual', 'Histórico'].map(x => (
                    <button className={tab === x ? 'active' : 'secondary'}
                        key={x} onClick={() => setTab(x)}>
                        {x}
                    </button>
                ))}
            </div>

            <ErrorText error={err || c.error} />

            {tab === 'Histórico' ? (
                <Panel>
                    <Table rows={history.data} columns={[
                        col('id', 'Nº'),
                        dateCol('opened', 'Abertura'),
                        dateCol('closed', 'Fechamento'),
                        cashCol('opening', 'Inicial'),
                        cashCol('expected', 'Esperado'),
                        cashCol('counted', 'Contado')
                    ]} onSelect={async (r) => {
                        try {
                            setSummary(await api(`/api/cash/${r.id}`));
                        } catch (e) {
                            setErr((e as Error).message);
                        }
                    }} />
                </Panel>
            ) : !c.data.open ? (
                <Panel title="Abrir caixa">
                    <Form submit={async (d) => {
                        await api('/api/cash/open', 'POST', {
                            opening: cents(str(d, 'opening'))
                        });
                        await refresh();
                    }} button="Abrir caixa">
                        <Field label="Dinheiro inicial para troco (R$)">
                            <input name="opening" type="number" min="0"
                                step="0.01" required defaultValue="0" />
                        </Field>
                    </Form>
                </Panel>
            ) : s && (
                <>
                    <CashSummary s={s} />

                    <div className="two">
                        <Panel title="Sangria ou suprimento">
                            <Form submit={async (d) => {
                                await api('/api/cash/move', 'POST', {
                                    kind: str(d, 'kind'),
                                    amount: cents(str(d, 'amount')),
                                    reason: str(d, 'reason')
                                });
                                await refresh();
                            }}>
                                <Field label="Tipo">
                                    <select name="kind">
                                        <option value="SUPPLY">Suprimento</option>
                                        <option value="WITHDRAWAL">Sangria</option>
                                    </select>
                                </Field>

                                <Field label="Valor (R$)">
                                    <input type="number" name="amount"
                                        min="0.01" step="0.01" required />
                                </Field>

                                <Field label="Motivo">
                                    <input name="reason" required />
                                </Field>
                            </Form>
                        </Panel>

                        <Panel title="Fechar caixa">
                            <Form button="Conferir e fechar" submit={async (d) => {
                                if (!window.confirm('Encerrar a sessão atual?'))
                                    return;

                                setSummary(await api('/api/cash/close', 'POST', {
                                    counted: cents(str(d, 'counted'))
                                }));

                                await refresh();
                            }}>
                                <Field label="Dinheiro contado fisicamente (R$)">
                                    <input name="counted" required type="number"
                                        min="0" step="0.01" />
                                </Field>
                                <p>Resolva pagamentos pendentes antes de fechar.</p>
                            </Form>
                        </Panel>
                    </div>
                </>
            )}

            {summary && (
                <Modal
                    title={summary.closed ? 'Resumo do caixa encerrado' : 'Detalhes do caixa'}
                    close={() => setSummary(null)}
                >
                    <div className="print-area">
                        <CashSummary s={summary} />
                    </div>

                    <button className="secondary no-print" onClick={() => window.print()}>
                        Imprimir / salvar PDF
                    </button>
                </Modal>
            )}
        </>
    );
}

function CashSummary({ s }: { s: Row }) {
    const ins = (s.movements || [])
        .filter((m: Row) => m.amount > 0 && m.kind !== 'SALE')
        .reduce((a: number, m: Row) => a + m.amount, 0);

    const outs = (s.movements || [])
        .filter((m: Row) => m.amount < 0)
        .reduce((a: number, m: Row) => a - m.amount, 0);

    return (
        <>
            <div className="kpis">
                <Kpi title="Vendas" value={money(s.sales)} tone="green" />
                <Kpi title="Dinheiro esperado" value={money(s.live_expected)} tone="blue" />
                <Kpi title="Outras entradas" value={money(ins)} tone="green" />
                <Kpi title="Saídas físicas" value={money(outs)} tone="red" />
            </div>

            <Panel title="Resumo da sessão">
                <p>
                    Abertura: {money(s.opening)} · {s.sales_count} vendas ·
                    Devoluções: {money(s.returned)}
                </p>

                <p>
                    <b>Resultado estimado da sessão: {
                        s.result_incomplete
                            ? 'Incompleto (custos ou taxas ausentes)'
                            : money(s.session_result)
                    }</b> · Despesas operacionais: {money(s.operating_expenses)}.
                </p>

                <p>
                    Margem bruta das vendas com custo conhecido:
                    {' '}{money(s.gross_margin_known)}
                    {' '}{s.unknown_cost > 0 && '— incompleta'}.
                    Não é lucro líquido do dia.
                </p>

                {s.closed && (
                    <p>
                        <b>Contado: {money(s.counted)} · Diferença: {money(s.counted - s.expected)}</b>
                    </p>
                )}

                <Table rows={s.methods || []} columns={[
                    methodCol,
                    cashCol('amount', 'Vendas brutas'),
                    cashCol('fee', 'Taxas informadas')
                ]} />
            </Panel>

            <Panel title="Movimentações">
                <Table rows={s.movements || []} columns={[
                    dateCol('at', 'Data'),
                    col('kind', 'Tipo'),
                    col('reason', 'Motivo'),
                    cashCol('amount', 'Valor'),
                    col('actor', 'Operador')
                ]} />
            </Panel>
        </>
    );
}

export function Purchases() {
    const purchases = useData<Row[]>('/api/purchases', []);
    const suppliers = useData<Row[]>('/api/suppliers', []);
    const products = useData<Row[]>('/api/stock', []);
    const [tab, setTab] = useState('Compras');
    const [modal, setModal] = useState(false);
    const [detail, setDetail] = useState<Row | null>(null);
    const [items, setItems] = useState<Row[]>([
        { product_id: '', qty: 1, cost: '' }
    ]);
    const [error, setError] = useState('');

    return (
        <>
            <Heading
                title="Compras e fornecedores"
                subtitle="Registre fornecedores e mercadorias recebidas integralmente."
                actions={
                    <button onClick={() => {
                        setItems([{ product_id: '', qty: 1, cost: '' }]);
                        setModal(true);
                    }}>
                        + Nova compra
                    </button>
                }
            />

            <div className="tabs">
                {['Compras', 'Fornecedores'].map(t => (
                    <button className={tab === t ? 'active' : 'secondary'}
                        key={t} onClick={() => setTab(t)}>
                        {t}
                    </button>
                ))}
            </div>

            <ErrorText error={error} />

            {tab === 'Compras' ? (
                <Panel>
                    <Table rows={purchases.data} columns={[
                        col('id', 'Compra'),
                        dateCol('at', 'Data'),
                        col('supplier', 'Fornecedor'),
                        cashCol('total', 'Total'),
                        col('note', 'Observação')
                    ]} onSelect={async (r) => {
                        try {
                            setDetail(await api(`/api/purchases/${r.id}`));
                        } catch (e) {
                            setError((e as Error).message);
                        }
                    }} />
                </Panel>
            ) : (
                <Panel title="Fornecedores">
                    <Form submit={async (d) => {
                        await api('/api/admin/suppliers', 'POST', {
                            name: str(d, 'name'),
                            contact: nullable(d, 'contact'),
                            document: nullable(d, 'document')
                        });
                        await suppliers.refresh();
                    }}>
                        <div className="fields">
                            <Field label="Nome">
                                <input name="name" required />
                            </Field>
                            <Field label="Contato">
                                <input name="contact" />
                            </Field>
                            <Field label="Documento">
                                <input name="document" />
                            </Field>
                        </div>
                    </Form>

                    <Table rows={suppliers.data} columns={[
                        col('id', 'Nº'),
                        col('name', 'Nome'),
                        col('contact', 'Contato')
                    ]} />
                </Panel>
            )}

            {modal && (
                <Modal title="Registrar compra recebida" close={() => setModal(false)}>
                    <Form submit={async (d) => {
                        await api('/api/admin/purchases', 'POST', {
                            supplier_id: optNum(d, 'supplier'),
                            note: nullable(d, 'note'),
                            items: items.map(i => ({
                                product_id: Number(i.product_id),
                                qty: Number(i.qty),
                                cost: cents(String(i.cost))
                            }))
                        });

                        setModal(false);
                        await purchases.refresh();
                        await products.refresh();
                    }}>
                        <Field label="Fornecedor">
                            <select name="supplier">
                                <option value="">Não informado</option>
                                {suppliers.data.map(r => (
                                    <option key={r.id} value={r.id}>{r.name}</option>
                                ))}
                            </select>
                        </Field>

                        {items.map((i, j) => (
                            <div className="fields" key={j}>
                                <Field label="Produto">
                                    <select required value={i.product_id}
                                        onChange={e => setItems(a =>
                                            a.map((x, k) => k === j
                                                ? { ...x, product_id: e.target.value }
                                                : x)
                                        )}>
                                        <option value="">Selecione</option>
                                        {products.data.map(r => (
                                            <option key={r.id} value={r.id}>{r.name}</option>
                                        ))}
                                    </select>
                                </Field>

                                <Field label="Quantidade">
                                    <input type="number" min="1" required value={i.qty}
                                        onChange={e => setItems(a =>
                                            a.map((x, k) => k === j
                                                ? { ...x, qty: e.target.value }
                                                : x)
                                        )} />
                                </Field>

                                <Field label="Custo unitário (R$)">
                                    <input required type="number" step="0.01"
                                        min="0" value={i.cost}
                                        onChange={e => setItems(a =>
                                            a.map((x, k) => k === j
                                                ? { ...x, cost: e.target.value }
                                                : x)
                                        )} />
                                </Field>

                                <button type="button" className="secondary"
                                    onClick={() => setItems(a => a.filter((_, k) => k !== j))}>
                                    Remover
                                </button>
                            </div>
                        ))}

                        <button type="button" className="secondary"
                            onClick={() => setItems(a => [
                                ...a, { product_id: '', qty: 1, cost: '' }
                            ])}>
                            + Item
                        </button>

                        <Field label="Observação">
                            <input name="note" />
                        </Field>

                        <p>
                            Registrar a compra atualiza estoque e custo médio.
                            Contas a pagar devem ser cadastradas separadamente,
                            sem duplicar despesas.
                        </p>
                    </Form>
                </Modal>
            )}

            {detail && (
                <Modal title={`Compra #${detail.purchase.id}`} close={() => setDetail(null)}>
                    <p>Total: {money(detail.purchase.total)}</p>
                    <Table rows={detail.items} columns={[
                        col('name', 'Produto'),
                        col('qty', 'Qtd.'),
                        cashCol('cost', 'Custo unitário')
                    ]} />
                </Modal>
            )}
        </>
    );
}

export function Finance() {
    const [tab, setTab] = useState('Visão geral');
    const [from, setFrom] = useState(periodStart);
    const [to, setTo] = useState(today);

    const report = useData<Row>(`/api/admin/report?from=${from}&to=${to}`, {});
    const pay = useData<Row[]>('/api/admin/accounts?direction=PAY', []);
    const receive = useData<Row[]>('/api/admin/accounts?direction=RECEIVE', []);
    const expenses = useData<Row[]>('/api/admin/expenses', []);

    const [account, setAccount] = useState<Row | null>(null);
    const x = report.data;

    return (
        <>
            <Heading title="Financeiro"
                subtitle="Vendas por modalidade, despesas e compromissos da loja." />

            <div className="tabs">
                {['Visão geral', 'Contas a pagar', 'Contas a receber', 'Despesas', 'Conciliação'].map(t => (
                    <button className={tab === t ? 'active' : 'secondary'}
                        key={t} onClick={() => setTab(t)}>
                        {t}
                    </button>
                ))}
            </div>

            {['Visão geral', 'Conciliação'].includes(tab) && (
                <>
                    <div className="inline">
                        <Field label="De">
                            <input type="date" value={from}
                                onChange={e => setFrom(e.target.value)} />
                        </Field>
                        <Field label="Até">
                            <input type="date" value={to}
                                onChange={e => setTo(e.target.value)} />
                        </Field>
                    </div>

                    <ErrorText error={report.error} />

                    <div className="kpis">
                        <Kpi title="Vendas brutas" value={money(x.sales || 0)} />
                        <Kpi title="Devoluções" value={money(x.returns || 0)} tone="amber" />
                        <Kpi title="Despesas" value={money(x.expenses || 0)} tone="red" />
                        <Result r={x} />
                    </div>

                    <Panel title="Recebimentos registrados por modalidade">
                        <Table rows={x.methods || []} columns={[
                            methodCol,
                            cashCol('amount', 'Valor bruto'),
                            cashCol('fee', 'Taxas informadas'),
                            {
                                key: 'net',
                                label: 'Líquido conhecido',
                                render: r => r.fee == null || r.unknown_fees > 0
                                    ? 'Não informado'
                                    : money(r.amount - r.fee)
                            }
                        ]} />

                        <p>
                            Não equivale ao saldo bancário.
                            Compare o extrato da operadora e do banco manualmente.
                        </p>

                        <Table rows={x.refund_methods || []} columns={[
                            methodCol,
                            cashCol('amount', 'Devolvido')
                        ]} />
                    </Panel>
                </>
            )}

            {tab.startsWith('Contas') && (
                <Panel title={tab}>
                    <Form submit={async (d) => {
                        await api('/api/admin/accounts', 'POST', {
                            direction: tab === 'Contas a pagar' ? 'PAY' : 'RECEIVE',
                            description: str(d, 'description'),
                            category: nullable(d, 'category'),
                            classification: str(d, 'classification') || 'OPERATING',
                            amount: cents(str(d, 'amount')),
                            due: str(d, 'due'),
                            recurrence: d.get('recurrence') === 'on'
                        });
                        await pay.refresh();
                        await receive.refresh();
                    }}>
                        <div className="fields">
                            <Field label="Descrição">
                                <input name="description" required />
                            </Field>

                            <Field label="Categoria">
                                <input name="category" />
                            </Field>

                            <Field label="Classificação">
                                <select name="classification">
                                    <option value="OPERATING">Despesa operacional</option>
                                    <option value="INVENTORY">Pagamento de mercadoria</option>
                                    <option value="OWNER">Retirada pessoal</option>
                                </select>
                            </Field>

                            <Field label="Valor (R$)">
                                <input name="amount" type="number"
                                    min="0.01" step="0.01" required />
                            </Field>

                            <Field label="Vencimento">
                                <input name="due" type="date" required defaultValue={today()} />
                            </Field>

                            <label>
                                <input type="checkbox" name="recurrence" />
                                {' '}Repetir mensalmente
                            </label>
                        </div>
                    </Form>

                    <Table rows={tab === 'Contas a pagar' ? pay.data : receive.data}
                        columns={[
                            col('description', 'Descrição'),
                            cashCol('amount', 'Valor'),
                            dateCol('due', 'Vencimento'),
                            {
                                key: 'state',
                                label: 'Situação',
                                render: r => (
                                    <span className={'status ' + (
                                        r.paid_at ? 'green' : r.due < today() ? 'red' : 'amber'
                                    )}>
                                        {r.paid_at ? 'Quitada' : r.due < today() ? 'Vencida' : 'Em aberto'}
                                    </span>
                                )
                            }
                        ]}
                        onSelect={r => setAccount(r)}
                    />
                </Panel>
            )}

            {account && (
                <Modal title={account.description} close={() => setAccount(null)}>
                    <p>{money(account.amount)} · {account.due}</p>

                    {account.paid_at ? (
                        <p>Quitada em {new Date(account.paid_at).toLocaleString('pt-BR')}</p>
                    ) : (
                        <Form button="Confirmar quitação integral" submit={async (d) => {
                            await api(`/api/admin/accounts/${account.id}/settle`, 'POST', {
                                method: str(d, 'method')
                            });

                            setAccount(null);
                            await pay.refresh();
                            await receive.refresh();
                            await expenses.refresh();
                            await report.refresh();
                        }}>
                            <Field label="Forma">
                                <select name="method">
                                    {methods.map(m => (
                                        <option key={m[0]} value={m[0]}>{m[1]}</option>
                                    ))}
                                </select>
                            </Field>
                        </Form>
                    )}
                </Modal>
            )}

            {tab === 'Despesas' && (
                <Panel title="Despesas realizadas">
                    <Form submit={async (d) => {
                        await api('/api/admin/expenses', 'POST', {
                            description: str(d, 'description'),
                            category: nullable(d, 'category'),
                            classification: str(d, 'classification') || 'OPERATING',
                            amount: cents(str(d, 'amount')),
                            method: str(d, 'method')
                        });

                        await expenses.refresh();
                        await report.refresh();
                    }}>
                        <div className="fields">
                            <Field label="Descrição">
                                <input name="description" required />
                            </Field>

                            <Field label="Categoria">
                                <input name="category" />
                            </Field>

                            <Field label="Classificação">
                                <select name="classification">
                                    <option value="OPERATING">Despesa operacional</option>
                                    <option value="INVENTORY">Pagamento de mercadoria</option>
                                    <option value="OWNER">Retirada pessoal</option>
                                </select>
                            </Field>

                            <Field label="Valor (R$)">
                                <input name="amount" type="number"
                                    min="0.01" step="0.01" required />
                            </Field>

                            <Field label="Forma">
                                <select name="method">
                                    {methods.map(m => (
                                        <option key={m[0]} value={m[0]}>{m[1]}</option>
                                    ))}
                                </select>
                            </Field>
                        </div>
                    </Form>

                    <Table rows={expenses.data} columns={[
                        dateCol('at', 'Data'),
                        col('description', 'Descrição'),
                        col('category', 'Categoria'),
                        cashCol('amount', 'Valor'),
                        methodCol
                    ]} />
                </Panel>
            )}
        </>
    );
}

export function Reports() {
    const [from, setFrom] = useState(periodStart);
    const [to, setTo] = useState(today);
    const [tab, setTab] = useState('Vendas');

    const r = useData<Row>(`/api/admin/report?from=${from}&to=${to}`, {});
    const stock = useData<Row[]>('/api/stock', []);
    const moves = useData<Row[]>('/api/stock/moves', []);
    const cash = useData<Row[]>('/api/cash/history', []);
    const expenses = useData<Row[]>('/api/admin/expenses', []);

    const x = r.data;

    return (
        <>
            <Heading title="Relatórios"
                subtitle="Consultar e imprimir relatórios gerenciais."
                actions={<button onClick={() => window.print()}>Imprimir / PDF</button>} />

            <div className="tabs">
                {['Vendas', 'Estoque', 'Caixa', 'Despesas', 'Lucro', 'Produtos'].map(t => (
                    <button className={tab === t ? 'active' : 'secondary'}
                        key={t} onClick={() => setTab(t)}>
                        {t}
                    </button>
                ))}
            </div>

            <div className="inline no-print">
                <Field label="De">
                    <input type="date" value={from}
                        onChange={e => setFrom(e.target.value)} />
                </Field>

                <Field label="Até">
                    <input type="date" value={to}
                        onChange={e => setTo(e.target.value)} />
                </Field>
            </div>

            <div className="print-area">
                <h2>Soel Variedades — {tab}</h2>
                <p>{from} a {to} (estoque: posição atual)</p>

                {tab === 'Vendas' && (
                    <>
                        <Kpi title="Vendas brutas" value={money(x.sales || 0)} />

                        <Table rows={x.daily || []} columns={[
                            dateCol('day', 'Dia'),
                            cashCol('total', 'Total')
                        ]} />

                        <Table rows={x.methods || []} columns={[
                            methodCol,
                            cashCol('amount', 'Valor')
                        ]} />
                    </>
                )}

                {tab === 'Estoque' && (
                    <>
                        <Table rows={stock.data} columns={[
                            col('name', 'Produto'),
                            col('stock', 'Saldo'),
                            col('minimum', 'Mínimo')
                        ]} />

                        <Table rows={moves.data.filter(m =>
                            localDay(m.at) >= from && localDay(m.at) <= to
                        )} columns={[
                            dateCol('at', 'Data'),
col('name', 'Produto'),
{
    key: 'kind',
    label: 'Tipo',
    render: movementLabel
},
{
    key: 'delta',
    label: 'Movimento',
    render: r => (
        <strong style={{
            color: Number(r.delta) > 0
                ? '#168847'
                : Number(r.delta) < 0
                    ? '#b91c1c'
                    : 'inherit'
        }}>
            {Number(r.delta) > 0 ? '+' : ''}{r.delta}
        </strong>
    )
}
                            
                        ]} />
                    </>
                )}

                {tab === 'Caixa' && (
                    <Table rows={cash.data.filter(m =>
                        localDay(m.opened) >= from && localDay(m.opened) <= to
                    )} columns={[
                        dateCol('opened', 'Abertura'),
                        dateCol('closed', 'Fechamento'),
                        cashCol('expected', 'Esperado'),
                        cashCol('counted', 'Contado')
                    ]} />
                )}

                {tab === 'Despesas' && (
                    <Table rows={expenses.data.filter(m =>
                        localDay(m.at) >= from && localDay(m.at) <= to
                    )} columns={[
                        dateCol('at', 'Data'),
                        col('description', 'Descrição'),
                        cashCol('amount', 'Valor')
                    ]} />
                )}

                {tab === 'Lucro' && (
                    <>
                        <Result r={x} />
                        <p>
                            CMV conhecido: {money(x.known_cost || 0)} ·
                            Despesas: {money(x.expenses || 0)} ·
                            Taxas conhecidas: {money(x.fees || 0)}.
                        </p>
                        <p>Não substitui apuração contábil ou fiscal.</p>
                    </>
                )}

                {tab === 'Produtos' && (
                    <Table rows={x.top || []} columns={[
                        col('name', 'Produto'),
                        col('qty', 'Qtd.'),
                        cashCol('amount', 'Vendas')
                    ]} />
                )}
            </div>
        </>
    );
}