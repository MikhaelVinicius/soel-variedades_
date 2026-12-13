import { useState, useEffect, useRef } from 'react';
import { api, cents, key, money, methods, methodName, type Row } from './api';
import { Heading, Panel, Table, col, cashCol, dateCol, Field, Form, Modal, useData, str, optNum, nullable, ErrorText } from './ui';

const statusName: Record<string, string> = {
    DRAFT: 'Rascunho',
    SUSPENDED: 'Suspensa',
    PAYMENT: 'Em pagamento',
    COMPLETED: 'Concluída',
    CANCELLED: 'Cancelada',
    PENDING: 'Pendente',
    APPROVED: 'Aprovado',
    DECLINED: 'Recusado',
    VOID: 'Estornado'
};

const statusCol = {
    key: 'status',
    label: 'Situação',
    render: (r: Row) => (
        <span className={'status ' + (
            r.status === 'COMPLETED' || r.status === 'APPROVED'
                ? 'green'
                : r.status === 'DECLINED' || r.status === 'CANCELLED'
                    ? 'red'
                    : 'amber'
        )}>
            {statusName[r.status] || r.status}
        </span>
    )
};

export function Sales({ selected, training = false, homologation = false }: {
    selected?: number;
    training?: boolean;
    homologation?: boolean;
}) {
    const [tab, setTab] = useState('Nova venda');
    const [q, setQ] = useState('');
    const [cart, setCart] = useState<Row[]>([]);
    const [discount, setDiscount] = useState('0');
    const [sale, setSale] = useState<Row | null>(null);
    const [detail, setDetail] = useState<Row | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const lock = useRef(false);
    const draftKey = useRef(key());

    const products = useData<Row[]>(`/api/products?q=${encodeURIComponent(q)}`, []);
    const history = useData<Row[]>('/api/sales', []);
    const returns = useData<Row[]>('/api/returns', []);
    const cash = useData<Row>('/api/cash', {});
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (selected)
            void open(selected);
    }, [selected]);

    async function run(fn: () => Promise<void>) {
        if (lock.current)
            return;

        lock.current = true;
        setBusy(true);
        setError('');

        try {
            await fn();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }

    async function open(id: number) {
        try {
            const d = await api<Row>(`/api/sales/${id}`);

            if (d.sale.status === 'PAYMENT') {
                setSale(d);
                setTab('Pagamento');
                return;
            }

            if (['DRAFT', 'SUSPENDED'].includes(d.sale.status)) {
                const saved = JSON.parse(d.sale.draft);
                const items = Array.isArray(saved.items) ? saved.items : [];

                const list = await Promise.all(
                    items.map(async (i: Row) => ({
                        ...await api<Row>(`/api/products/${i.product_id}`),
                        qty: i.qty
                    }))
                );

                setCart(list);
                setDiscount(String((saved.discount || 0) / 100));
                setSale(d);
                setTab('Nova venda');
                return;
            }

            setDetail(d);
        } catch (e) {
            setError((e as Error).message);
        }
    }

    function add(p: Row) {
        setError('');

        setCart(old => {
            const r = old.find(x => x.id === p.id);

            if ((r?.qty || 0) >= p.stock) {
                setError('Estoque insuficiente');
                return old;
            }

            return r
                ? old.map(x => x.id === p.id
                    ? { ...x, qty: x.qty + 1 }
                    : x)
                : [...old, { ...p, qty: 1 }];
        });
    }

    const subtotal = cart.reduce(
        (a, p) => a + p.effective_price * p.qty, 0
    );

    const body = () => ({
        items: cart.map(p => ({
            product_id: p.id,
            qty: p.qty
        })),
        discount: cents(discount || '0')
    });

    async function ensure() {
        if (sale)
            return sale.sale.id;

        const r = await api<Row>('/api/sales', 'POST', {
            request_id: draftKey.current
        });

        setSale({
            sale: {
                id: r.id,
                status: 'DRAFT'
            }
        });

        return r.id;
    }

    function reset() {
        setSale(null);
        setCart([]);
        setDiscount('0');
        draftKey.current = key();
        setTab('Nova venda');
        void history.refresh();
        void products.refresh();
    }

    function print(d: Row) {
        setDetail(d);
        setTimeout(() => window.print(), 150);
    }

    return (
        <>
            <Heading
                title="Vendas (PDV)"
                subtitle="Venda rápida, pagamentos e histórico."
                actions={
                    <span className={'status ' + (
                        cash.data.open ? 'green' : 'red'
                    )}>
                        {cash.data.open ? 'Caixa aberto' : 'Caixa fechado'}
                    </span>
                }
            />

            <div className="tabs">
                {['Nova venda', 'Vendas suspensas', 'Histórico', 'Trocas e devoluções'].map(t => (
                    <button
                        key={t}
                        disabled={tab === 'Pagamento' && t === 'Nova venda'}
                        className={tab === t ? 'active' : 'secondary'}
                        onClick={() => {
                            setTab(t);
                            void history.refresh();
                        }}
                    >
                        {t}
                    </button>
                ))}

                {sale?.sale.status === 'PAYMENT' && (
                    <button onClick={() => setTab('Pagamento')}>
                        Retomar pagamento #{sale.sale.id}
                    </button>
                )}
            </div>

            <ErrorText error={error || history.error} />

            {tab === 'Nova venda' && (
                <div className="pos-grid">
                    <Panel title="Buscar produtos">
                        <input
                            ref={input}
                            value={q}
                            onChange={e => setQ(e.target.value)}
                            placeholder="Nome, referência ou número"
                            autoFocus
                        />

                        <div className="product-grid">
                            {products.data.map(p => (
                                <button
                                    className="product-card"
                                    disabled={p.stock === 0}
                                    key={p.id}
                                    onClick={() => add(p)}
                                >
                                    {p.image && <img src={p.image} />}
                                    <span>{p.name}</span>
                                    <strong>{money(p.effective_price)}</strong>
                                    <small>{p.stock} disponíveis</small>
                                </button>
                            ))}
                        </div>
                    </Panel>

                    <Panel title="Carrinho de venda">
                        <Table
                            rows={cart}
                            columns={[
                                col('name', 'Produto'),
                                {
                                    key: 'qty',
                                    label: 'Quantidade',
                                    render: r => (
                                        <input
                                            className="qty"
                                            aria-label={'Quantidade ' + r.name}
                                            type="number"
                                            min="1"
                                            max={r.stock}
                                            value={r.qty}
                                            onChange={e => setCart(a =>
                                                a.map(x => x.id === r.id
                                                    ? {
                                                        ...x,
                                                        qty: Math.max(
                                                            1,
                                                            Math.min(
                                                                r.stock,
                                                                Number(e.target.value) || 1
                                                            )
                                                        )
                                                    }
                                                    : x)
                                            )}
                                        />
                                    )
                                },
                                {
                                    key: 'total',
                                    label: 'Subtotal',
                                    render: r => money(r.qty * r.effective_price)
                                },
                                {
                                    key: 'remove',
                                    label: '',
                                    render: r => (
                                        <button
                                            className="secondary"
                                            onClick={() => setCart(a =>
                                                a.filter(x => x.id !== r.id)
                                            )}
                                        >
                                            Remover
                                        </button>
                                    )
                                }
                            ]}
                        />

                        <Field label="Desconto adicional (R$)">
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={discount}
                                onChange={e => setDiscount(e.target.value)}
                            />
                        </Field>

                        <div className="total">
                            Total previsto
                            <strong>
                                {money(Math.max(
                                    0,
                                    subtotal - Math.round((Number(discount) || 0) * 100)
                                ))}
                            </strong>
                        </div>

                        <div className="actions">
                            <button
                                className="secondary"
                                disabled={busy || !cart.length}
                                onClick={() => run(async () => {
                                    const id = await ensure();

                                    await api(`/api/sales/${id}/draft`, 'PUT', {
                                        ...body(),
                                        suspended: true
                                    });

                                    reset();
                                    setTab('Vendas suspensas');
                                })}
                            >
                                Suspender
                            </button>

                            <button
                                disabled={busy || !cart.length || !cash.data.open}
                                onClick={() => run(async () => {
                                    const id = await ensure();

                                    setSale(await api(
                                        `/api/sales/${id}/prepare`,
                                        'POST',
                                        body()
                                    ));

                                    setTab('Pagamento');
                                })}
                            >
                                Ir ao pagamento
                            </button>

                            <button
                                className="secondary"
                                disabled={busy}
                                onClick={() => run(async () => {
                                    if (sale)
                                        await api(`/api/sales/${sale.sale.id}/cancel`, 'POST');

                                    reset();
                                })}
                            >
                                Limpar / cancelar
                            </button>
                        </div>
                    </Panel>
                </div>
            )}

            {tab === 'Pagamento' && sale && (
                <Payment
                    training={training}
                    homologation={homologation}
                    sale={sale}
                    update={setSale}
                    done={d => {
                        reset();
                        setDetail(d);
                    }}
                    suspend={() => {
                        setTab('Vendas suspensas');
                        void history.refresh();
                    }}
                />
            )}

            {['Histórico', 'Vendas suspensas'].includes(tab) && (
                <Panel>
                    <Table
                        rows={history.data.filter(r =>
                            tab === 'Histórico' ||
                            ['DRAFT', 'SUSPENDED', 'PAYMENT'].includes(r.status)
                        )}
                        columns={[
                            col('id', 'Venda'),
                            dateCol('at', 'Data'),
                            cashCol('total', 'Total'),
                            statusCol,
                            col('actor', 'Operador')
                        ]}
                        onSelect={r => {
                            if (
                                sale &&
                                sale.sale.status === 'PAYMENT' &&
                                sale.sale.id !== r.id
                            ) {
                                setError('Retome ou resolva o pagamento em andamento antes de abrir outro');
                                return;
                            }

                            void open(r.id);
                        }}
                    />
                </Panel>
            )}

            {tab === 'Trocas e devoluções' && (
                <Refunds
                    products={products.data}
                    rows={returns.data}
                    refresh={returns.refresh}
                />
            )}

            {detail && (
                <Modal
                    title={`Venda #${detail.sale.id}`}
                    close={() => setDetail(null)}
                >
                    <Receipt detail={detail} />

                    <div className="actions no-print">
                        {detail.sale.status === 'COMPLETED' && (
                            <button
                                className="secondary"
                                onClick={() => print(detail)}
                            >
                                Imprimir / salvar PDF
                            </button>
                        )}

                        <button onClick={() => {
    setDetail(null);
    setTab('Trocas e devoluções');
}}>
    Registrar devolução
</button>

{detail.sale.status === 'COMPLETED' && (
    <button
        type="button"
        style={{
            background: '#168847',
            color: '#ffffff'
        }}
        onClick={() => setDetail(null)}
    >
        Concluir
    </button>
)}

                        
                    </div>
                </Modal>
            )}
        </>
    );
}

function Payment({ sale, update, done, suspend, training, homologation }: {
    sale: Row;
    training: boolean;
    homologation: boolean;
    update: (r: Row) => void;
    done: (r: Row) => void;
    suspend: () => void;
}) {
    const v = sale.sale;
    const id = v.id;
    const payments = sale.payments || [];

    const used = payments
        .filter((p: Row) => ['APPROVED', 'PENDING'].includes(p.status))
        .reduce((a: number, p: Row) => a + p.amount, 0);

    const approved = payments
        .filter((p: Row) => p.status === 'APPROVED')
        .reduce((a: number, p: Row) => a + p.amount, 0);

    const [method, setMethod] = useState('CASH');
    const [value, setValue] = useState(String((v.total - used) / 100));
    const [received, setReceived] = useState(String((v.total - used) / 100));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [mode, setMode] = useState('MANUAL');

    const req = useRef(key());
    const lock = useRef(false);
    const terminals = useData<Row[]>('/api/terminals', []);

    async function refresh() {
        const d = await api<Row>(`/api/sales/${id}`);
        update(d);

        const remaining = d.sale.total - d.payments
            .filter((p: Row) => ['APPROVED', 'PENDING'].includes(p.status))
            .reduce((a: number, p: Row) => a + p.amount, 0);

        setValue(String(remaining / 100));
        setReceived(String(remaining / 100));
    }

    useEffect(() => {
        if (!payments.some((p: Row) =>
            p.status === 'PENDING' && p.mode === 'SIMULATED'
        ))
            return;

        const timer = setInterval(() => {
            if (!lock.current)
                void refresh().catch(e => setError(e.message));
        }, 1800);

        return () => clearInterval(timer);
    }, [id, used, payments.map((p: Row) => p.status).join(',')]);

    async function run(f: () => Promise<void>) {
        if (lock.current)
            return;

        lock.current = true;
        setBusy(true);
        setError('');

        try {
            await f();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }

    return (
        <div className="pos-grid">
            <Panel title={`Pagamento da venda #${id}`}>
                <div className="total">
                    Total a receber
                    <strong>{money(v.total)}</strong>
                </div>

                <p>
                    Aprovado: {money(approved)} · Disponível para nova cobrança: {money(v.total - used)}
                </p>

                {!payments.some((p: Row) => p.status === 'PENDING') && used < v.total && (
                    <Form
                        button="Registrar tentativa de pagamento"
                        submit={async (d) => {
                            if (busy)
                                return;

                            const amount = cents(value);

                            await api(`/api/sales/${id}/payments`, 'POST', {
                                request_id: req.current,
                                method,
                                amount,
                                received: method === 'CASH' ? cents(received) : null,
                                mode: method === 'CASH' || !training ? 'MANUAL' : mode,
                                terminal_id: optNum(d, 'terminal'),
                                fee: method === 'CASH'
                                    ? 0
                                    : str(d, 'fee')
                                        ? cents(str(d, 'fee'))
                                        : null
                            });

                            req.current = key();
                            await refresh();
                        }}
                    >
                        <div className="payment-options">
                            {methods.map(m => (
                                <button
                                    className={method === m[0] ? 'active' : 'secondary'}
                                    type="button"
                                    key={m[0]}
                                    onClick={() => setMethod(m[0])}
                                >
                                    {m[1]}
                                </button>
                            ))}
                        </div>

                        <Field label="Valor desta forma (R$)">
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={value}
                                onChange={e => setValue(e.target.value)}
                                required
                            />
                        </Field>

                        {method === 'CASH' ? (
                            <>
                                <Field label="Valor recebido (R$)">
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={received}
                                        onChange={e => setReceived(e.target.value)}
                                        required
                                    />
                                </Field>

                                <p>
                                    Troco: {money(Math.max(
                                        0,
                                        Math.round((Number(received) - Number(value)) * 100)
                                    ))}
                                </p>
                            </>
                        ) : (
                            <>
                                <Field label="Modo">
                                    <select
                                        value={training ? mode : 'MANUAL'}
                                        onChange={e => setMode(e.target.value)}
                                    >
                                        <option value="MANUAL">
                                            Manual — confirme na maquininha
                                        </option>
                                        {training && (
                                            <option value="SIMULATED">
                                                Simulado — somente treinamento
                                            </option>
                                        )}
                                    </select>
                                </Field>

                                <Field label="Terminal opcional">
                                    <select name="terminal">
                                        <option value="">Não informado</option>

                                        {terminals.data.filter(t => t.active).map(t => (
                                            <option key={t.id} value={t.id}>
                                                {t.name}
                                            </option>
                                        ))}
                                    </select>
                                </Field>

                                <Field label="Taxa conhecida (R$), opcional">
                                    <input
                                        name="fee"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                    />
                                </Field>
                            </>
                        )}
                    </Form>
                )}

                <p className="notice">
                    {training || homologation
                        ? 'Ambiente de teste: não realize cobranças reais.'
                        : 'Pagamento manual: confirme somente após verificar o recebimento em dinheiro, cartão ou Pix. O sistema não envia cobranças.'}{' '}
                    Não crie outra cobrança enquanto uma tentativa estiver pendente.
                </p>
            </Panel>

            <Panel title="Tentativas e confirmação">
                <Table
                    rows={payments}
                    columns={[
                        {
                            key: 'method',
                            label: 'Forma',
                            render: r => methodName(r.method)
                        },
                        cashCol('amount', 'Valor'),
                        statusCol,
                        {
                            key: 'action',
                            label: 'Ação',
                            render: r => r.status === 'PENDING' ? (
                                <div className="actions">
                                    <button
                                        disabled={busy}
                                        onClick={() => run(async () => {
                                            if (!window.confirm(
                                                r.mode === 'SIMULATED'
                                                    ? 'Simular aprovação?'
                                                    : training || homologation
                                                        ? 'Confirma o recebimento de teste?'
                                                        : 'Confirma que verificou o recebimento real?'
                                            ))
                                                return;

                                            await api(`/api/payments/${r.id}/confirm`, 'POST', {
                                                received: true
                                            });

                                            await refresh();
                                        })}
                                    >
                                        Recebido
                                    </button>

                                    <button
                                        className="secondary"
                                        disabled={busy}
                                        onClick={() => run(async () => {
                                            if (!window.confirm('Confirma que a tentativa foi recusada e não houve cobrança?'))
                                                return;

                                            await api(`/api/payments/${r.id}/confirm`, 'POST', {
                                                received: false
                                            });

                                            await refresh();
                                        })}
                                    >
                                        Recusado
                                    </button>
                                </div>
                            ) : r.status === 'APPROVED' ? (
                                <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() => run(async () => {
                                        if (!window.confirm('O valor foi efetivamente devolvido/estornado fora do sistema?'))
                                            return;

                                        await api(`/api/payments/${r.id}/void`, 'POST', {
                                            verified: true,
                                            reason: 'Estorno verificado pelo operador'
                                        });

                                        await refresh();
                                    })}
                                >
                                    Registrar estorno
                                </button>
                            ) : null
                        }
                    ]}
                />

                <ErrorText error={error} />

                <div className="actions">
                    <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => run(refresh)}
                    >
                        Consultar estado local
                    </button>

                    <button className="secondary" onClick={suspend}>
                        Suspender / sair
                    </button>

                    <button
                        disabled={
                            busy ||
                            approved !== v.total ||
                            payments.some((p: Row) => p.status === 'PENDING')
                        }
                        onClick={() => run(async () =>
                            done(await api(`/api/sales/${id}/complete`, 'POST'))
                        )}
                    >
                        Concluir venda
                    </button>

                    <button
                        className="secondary"
                        disabled={
                            busy ||
                            payments.some((p: Row) =>
                                ['PENDING', 'APPROVED'].includes(p.status)
                            )
                        }
                        onClick={() => run(async () => {
                            await api(`/api/sales/${id}/cancel`, 'POST');
                            done(await api(`/api/sales/${id}`));
                        })}
                    >
                        Cancelar
                    </button>
                </div>
            </Panel>
        </div>
    );
}

function Receipt({ detail }: {
    detail: Row;
}) {
    const v = detail.sale;

    return (
        <div className="receipt print-area">
            <img src="/logo.png" alt="Soel Variedades" />

            <h2>Comprovante de venda #{v.id}</h2>

            <p>DOCUMENTO NÃO FISCAL · {statusName[v.status]}</p>

            <Table
                rows={detail.items}
                columns={[
                    col('name', 'Produto'),
                    col('qty', 'Qtd.'),
                    cashCol('unit_price', 'Unitário'),
                    cashCol('net', 'Total')
                ]}
            />

            <p>
                Subtotal: {money(v.subtotal)} · Descontos: {money(v.discount)}
            </p>

            <h2>Total: {money(v.total)}</h2>

            {detail.payments
                .filter((p: Row) => p.status === 'APPROVED')
                .map((p: Row) => (
                    <p key={p.id}>
                        {methodName(p.method)}: {money(p.amount)}
                        {' '}
                        {p.method === 'CASH' && p.received != null &&
                            `· Troco: ${money(p.received - p.amount)}`}
                    </p>
                ))}

            <p>
                {new Date(v.completed_at || v.at).toLocaleString('pt-BR')} · {v.actor}
            </p>
        </div>
    );
}

function Refunds({ products, rows, refresh }: {
    products: Row[];
    rows: Row[];
    refresh: () => Promise<unknown>;
}) {
    const [linked, setLinked] = useState(false);
    const [detail, setDetail] = useState<Row | null>(null);
    const req = useRef(key());

    return (
        <>
            <Panel title="Troca ou devolução">
                <label>
                    <input
                        type="checkbox"
                        checked={linked}
                        onChange={e => setLinked(e.target.checked)}
                    />
                    {' '}Tenho o número da venda original
                </label>

                {linked && (
                    <Form
                        button="Localizar venda"
                        submit={async (d) =>
                            setDetail(await api(`/api/sales/${Number(str(d, 'sale'))}`))
                        }
                    >
                        <Field label="Número da venda">
                            <input
                                type="number"
                                name="sale"
                                min="1"
                                required
                            />
                        </Field>
                    </Form>
                )}

                <Form
                    button="Registrar devolução efetivada"
                    submit={async (d) => {
                        if (!window.confirm('Confirma que o valor foi efetivamente devolvido ao comprador?'))
                            return;

                        await api('/api/returns', 'POST', {
                            request_id: req.current,
                            sale_item_id: linked ? Number(str(d, 'item')) : null,
                            product_id: linked ? null : Number(str(d, 'product')),
                            qty: Number(str(d, 'qty')),
                            amount: linked ? null : cents(str(d, 'amount')),
                            method: str(d, 'method'),
                            resell: d.get('resell') === 'on',
                            reason: nullable(d, 'reason')
                        });

                        req.current = key();
                        await refresh();
                    }}
                >
                    <div className="fields">
                        {linked ? (
                            <Field label="Item original">
                                <select name="item" required>
                                    <option value="">Selecione</option>

                                    {detail?.items.map((r: Row) => (
                                        <option key={r.id} value={r.id}>
                                            {r.name} · {r.qty} un. · {money(r.net)}
                                        </option>
                                    ))}
                                </select>
                            </Field>
                        ) : (
                            <>
                                <Field label="Produto">
                                    <select name="product" required>
                                        <option value="">Selecione</option>

                                        {products.map(p => (
                                            <option key={p.id} value={p.id}>
                                                {p.name}
                                            </option>
                                        ))}
                                    </select>
                                </Field>

                                <Field label="Valor devolvido (R$)">
                                    <input
                                        name="amount"
                                        required
                                        min="0"
                                        step="0.01"
                                        type="number"
                                    />
                                </Field>
                            </>
                        )}

                        <Field label="Quantidade">
                            <input
                                name="qty"
                                type="number"
                                min="1"
                                defaultValue="1"
                                required
                            />
                        </Field>

                        <Field label="Forma de devolução">
                            <select name="method">
                                {methods.map(m => (
                                    <option key={m[0]} value={m[0]}>
                                        {m[1]}
                                    </option>
                                ))}
                            </select>
                        </Field>

                        <Field label="Observação opcional">
                            <input name="reason" />
                        </Field>

                        <label>
                            <input name="resell" type="checkbox" />
                            {' '}Produto em condições de voltar ao estoque
                        </label>
                    </div>

                    <p>
                        Troca: registre a devolução e faça uma nova venda.
                        Estorno eletrônico é feito na operadora antes do registro.
                    </p>
                </Form>
            </Panel>

            <Panel title="Histórico">
                <Table
                    rows={rows}
                    columns={[
                        dateCol('at', 'Data'),
                        col('name', 'Produto'),
                        col('qty', 'Qtd.'),
                        cashCol('amount', 'Devolvido'),
                        col('method', 'Forma'),
                        col('resell', 'Reposição')
                    ]}
                />
            </Panel>
        </>
    );
}