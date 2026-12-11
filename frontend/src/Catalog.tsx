
import { useState, useEffect } from 'react';
import { api, cents, money, today, type Row } from './api';
import {
    Heading, Panel, Table, col, cashCol, dateCol,
    Field, Form, Modal, Help, useData, str,
    nullable, optNum, ErrorText
} from './ui';
import { StockEntry } from './StockEntry';
import { movementReasons, movementReason, movementKind, movementLabel, type MovementOperation } from './stockMovements';
import { ProductAutocomplete } from './ProductAutocomplete';

export function Calculator({ cost, onPrice }: {
    cost: string;
    onPrice: (v: string) => void;
}) {
    const [advanced, setAdvanced] = useState(false);
    const [freight, setFreight] = useState('0');
    const [extra, setExtra] = useState('0');
    const [fee, setFee] = useState('3');
    const [margin, setMargin] = useState('30');

    const unit = Number(cost || 0) +
        (advanced ? Number(freight || 0) + Number(extra || 0) : 0);

    const rate = advanced ? Number(fee) : 0;
    const m = Number(margin);

    const valid =
        cost.trim() !== '' &&
        unit > 0 &&
        rate >= 0 &&
        m >= 0 &&
        rate + m < 100;

    const price = valid
        ? Math.ceil(unit / (1 - (rate + m) / 100) * 100)
        : 0;

    return (
        <Panel title="Formação de preço">
            <p>
                Margem desejada sobre o preço de venda.
                <Help>
                    Margem não é acréscimo sobre o custo.
                    Frete e despesas devem ser rateados por unidade;
                    o resultado é estimado.
                </Help>
            </p>

            <label>
                <input
                    type="checkbox"
                    checked={advanced}
                    onChange={e => setAdvanced(e.target.checked)}
                />
                {' '}Personalizar custos
            </label>

            <div className="fields">
                {advanced && (
                    <>
                        <Field label="Frete por unidade (R$)">
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={freight}
                                onChange={e => setFreight(e.target.value)}
                            />
                        </Field>

                        <Field label="Outros custos por unidade (R$)">
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={extra}
                                onChange={e => setExtra(e.target.value)}
                            />
                        </Field>

                        <Field label="Taxas/tributos sobre venda (%)">
                            <input
                                type="number"
                                min="0"
                                max="99"
                                step="0.1"
                                value={fee}
                                onChange={e => setFee(e.target.value)}
                            />
                        </Field>
                    </>
                )}

                <Field label="Margem desejada (%)">
                    <input
                        type="number"
                        min="0"
                        max="99"
                        value={margin}
                        onChange={e => setMargin(e.target.value)}
                    />
                </Field>
            </div>

            {valid ? (
                <div className="price-result">
                    <strong>{money(price)}</strong>

                    <span>
                        Resultado estimado: {
                            money(Math.round(
                                price - unit * 100 - price * rate / 100
                            ))
                        }
                    </span>

                    <button
                        type="button"
                        onClick={() => onPrice((price / 100).toFixed(2))}
                    >
                        Usar preço sugerido
                    </button>
                </div>
            ) : (
                <p>
                    Informe custo e percentuais válidos
                    (soma inferior a 100%).
                </p>
            )}
        </Panel>
    );
}

function ProductForm({ product, done }: {
    product?: Row;
    done: () => void;
}) {
    const cats = useData<Row[]>('/api/categories', []);
    const products = useData<Row[]>('/api/products', []);

    const [price, setPrice] = useState(
        product ? String(product.price / 100) : ''
    );

    const [cost, setCost] = useState(
        product?.cost == null ? '' : String(product.cost / 100)
    );

    const [kit, setKit] = useState(!!product?.kit);

    const [components, setComponents] = useState<Row[]>(
        product?.components || []
    );

    const [image, setImage] = useState<string | null>(
        product?.image || null
    );

    const [imageError, setImageError] = useState('');

    return (
        <Form submit={async d => {
            const body = {
                name: str(d, 'name'),
                reference: nullable(d, 'reference'),
                description: nullable(d, 'description'),
                category_id: optNum(d, 'category_id'),
                price: cents(price),
                cost: cost.trim() ? cents(cost) : null,
                minimum: optNum(d, 'minimum'),
                stock: Number(str(d, 'stock') || 0),
                kit,
                components: components.map(c => ({
                    product_id: Number(c.product_id),
                    qty: Number(c.qty)
                })),
                image,
                fiscal_code: nullable(d, 'fiscal_code')
            };

            await api(
                product
                    ? `/api/admin/products/${product.id}`
                    : '/api/admin/products',
                product ? 'PUT' : 'POST',
                body
            );

            done();
        }}>
            <div className="fields">
                <Field label="Nome *">
                    <input
                        name="name"
                        required
                        defaultValue={product?.name}
                    />
                </Field>

                <Field label="Referência">
                    <input
                        name="reference"
                        defaultValue={product?.reference ?? ''}
                    />
                </Field>

                <Field label="Categoria">
                    <select
                        name="category_id"
                        defaultValue={product?.category_id ?? ''}
                    >
                        <option value="">Sem categoria</option>

                        {cats.data.map(c => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                </Field>

                <Field label="Preço de venda (R$) *">
                    <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={price}
                        onChange={e => setPrice(e.target.value)}
                    />
                </Field>

                <Field label={
                    <>
                        Custo de aquisição (R$)
                        <Help>
                            Opcional. Sem custo não calculamos lucro real.
                        </Help>
                    </>
                }>
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={cost}
                        onChange={e => setCost(e.target.value)}
                    />
                </Field>

                {!product && !kit && (
                    <Field label="Estoque inicial">
                        <input
                            name="stock"
                            type="number"
                            min="0"
                            defaultValue="0"
                        />
                    </Field>
                )}

                <Field label="Estoque mínimo">
                    <input
                        name="minimum"
                        type="number"
                        min="0"
                        defaultValue={product?.minimum ?? ''}
                    />
                </Field>

                <Field label="Código fiscal (a validar com contador)">
                    <input
                        name="fiscal_code"
                        defaultValue={product?.fiscal_code ?? ''}
                    />
                </Field>

                <Field label="Descrição">
                    <textarea
                        name="description"
                        defaultValue={product?.description ?? ''}
                    />
                </Field>

                <Field label="Imagem opcional">
                    <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={e => {
                            const f = e.target.files?.[0];

                            if (!f) return;

                            if (f.size > 700000) {
                                setImageError('Use imagem de até 700 KB');
                                return;
                            }

                            setImageError('');

                            const r = new FileReader();

                            r.onload = () => setImage(String(r.result));
                            r.readAsDataURL(f);
                        }}
                    />

                    {image && (
                        <>
                            <img className="thumb" src={image}/>

                            <button
                                type="button"
                                className="secondary"
                                onClick={() => setImage(null)}
                            >
                                Remover imagem
                            </button>
                        </>
                    )}

                    {imageError}
                </Field>
            </div>

            <label>
                <input
                    type="checkbox"
                    checked={kit}
                    disabled={!!product}
                    onChange={e => setKit(e.target.checked)}
                />
                {' '}Kit virtual (baixa componentes)
            </label>

            {kit && (
                <Panel title="Componentes do kit">
                    {components.map((c, i) => (
                        <div className="inline" key={i}>
                            <select
                                required
                                value={c.product_id || ''}
                                onChange={e => setComponents(a =>
                                    a.map((v, j) =>
                                        j === i
                                            ? {
                                                ...v,
                                                product_id: Number(e.target.value)
                                            }
                                            : v
                                    )
                                )}
                            >
                                <option value="">Produto</option>

                                {products.data
                                    .filter(p => !p.kit)
                                    .map(p => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                            </select>

                            <input
                                type="number"
                                min="1"
                                required
                                value={c.qty}
                                onChange={e => setComponents(a =>
                                    a.map((v, j) =>
                                        j === i
                                            ? {
                                                ...v,
                                                qty: Number(e.target.value)
                                            }
                                            : v
                                    )
                                )}
                            />

                            <button
                                type="button"
                                className="secondary"
                                onClick={() => setComponents(a =>
                                    a.filter((_, j) => j !== i)
                                )}
                            >
                                Remover
                            </button>
                        </div>
                    ))}

                    <button
                        type="button"
                        className="secondary"
                        onClick={() => setComponents(a => [
                            ...a,
                            { product_id: '', qty: 1 }
                        ])}
                    >
                        + Componente
                    </button>
                </Panel>
            )}

            <Calculator cost={cost} onPrice={setPrice}/>
        </Form>
    );
}

export function Products({ admin, selected }: {
    admin: boolean;
    selected?: number;
}) {
    const [q, setQ] = useState('');
    const [archived, setArchived] = useState(false);
    const [page, setPage] = useState(0);
    const [tab, setTab] = useState('Produtos');

    const [modal, setModal] = useState<string | null>(null);
    const [p, setP] = useState<Row>();
    const [history, setHistory] = useState<Row[]>([]);
    const [error, setError] = useState('');

    const [deleteError, setDeleteError] = useState('');
    const [deleting, setDeleting] = useState(false);

    const data = useData<Row[]>(
        `/api/products?q=${encodeURIComponent(q)}&archived=${archived}&page=${page}`,
        []
    );

    const cats = useData<Row[]>('/api/categories', []);
    const promos = useData<Row[]>('/api/promotions', []);

    async function detail(id: number) {
        try {
            setError('');
            setDeleteError('');

            setP(await api(`/api/products/${id}`));

            setHistory(
                await api(`/api/products/${id}/prices`)
            );

            setModal('detail');

        } catch (e) {
            setError((e as Error).message);
        }
    }

    async function deleteProduct() {
        if (!p || deleting || !admin) return;

        setDeleting(true);
        setDeleteError('');

        try {
            await api(
                `/api/admin/products/${p.id}`,
                'DELETE'
            );

            setModal(null);
            setP(undefined);
            setHistory([]);

            await data.refresh();

        } catch (e) {
            setDeleteError((e as Error).message);

        } finally {
            setDeleting(false);
        }
    }

    useEffect(() => {
        if (selected) void detail(selected);
    }, [selected]);

    return (
        <>
            <Heading
                title="Produtos"
                subtitle="Cadastro, categorias, kits, preços e promoções."
                actions={admin && (
                    <button onClick={() => {
                        setP(undefined);
                        setModal('edit');
                    }}>
                        + Novo produto
                    </button>
                )}
            />

            <div className="tabs">
                {[
                    'Produtos',
                    'Categorias',
                    'Promoções',
                    'Importação'
                ]
                    .filter(x => admin || x === 'Produtos')
                    .map(x => (
                        <button
                            className={tab === x ? 'active' : 'secondary'}
                            key={x}
                            onClick={() => setTab(x)}
                        >
                            {x}
                        </button>
                    ))}
            </div>

            <ErrorText error={error || data.error}/>

            {tab === 'Produtos' && (
                <Panel>
                    <div className="inline">
                        <input
                            placeholder="Buscar nome, número ou referência"
                            value={q}
                            onChange={e => {
                                setQ(e.target.value);
                                setPage(0);
                            }}
                        />

                        <label>
                            <input
                                type="checkbox"
                                checked={archived}
                                onChange={e => {
                                    setArchived(e.target.checked);
                                    setPage(0);
                                }}
                            />
                            {' '}Produtos arquivados
                        </label>
                    </div>

                    <Table
                        rows={data.data}
                        columns={[
                            col('id', 'Nº'),
                            {
                                key: 'name',
                                label: 'Produto',
                                render: r => (
                                    <span className="product-name">
                                        {r.image && (
                                            <img
                                                className="thumb"
                                                src={r.image}
                                            />
                                        )}
                                        {' '}{r.name}
                                        {r.kit === 1 ? ' (kit)' : ''}
                                    </span>
                                )
                            },
                            cashCol('price', 'Preço'),
                            cashCol('effective_price', 'Preço atual'),
                            col('stock', 'Estoque'),
                            {
                                key: 'status',
                                label: 'Situação',
                                render: r => (
                                    <span className={
                                        'status ' +
                                        (
                                            r.stock === 0
                                                ? 'red'
                                                : r.minimum != null &&
                                                  r.stock <= r.minimum
                                                    ? 'amber'
                                                    : 'green'
                                        )
                                    }>
                                        {
                                            r.stock === 0
                                                ? 'Sem estoque'
                                                : r.minimum != null &&
                                                  r.stock <= r.minimum
                                                    ? 'Baixo'
                                                    : 'Em estoque'
                                        }
                                    </span>
                                )
                            }
                        ]}
                        onSelect={r => void detail(r.id)}
                    />

                    <div className="inline">
                        <button
                            className="secondary"
                            disabled={!page}
                            onClick={() => setPage(page - 1)}
                        >
                            Anterior
                        </button>

                        Página {page + 1}

                        <button
                            className="secondary"
                            disabled={data.data.length < 100}
                            onClick={() => setPage(page + 1)}
                        >
                            Próxima
                        </button>
                    </div>
                </Panel>
            )}

            {tab === 'Categorias' && (
                <Panel title="Categorias">
                    <Form submit={async d => {
                        await api(
                            '/api/admin/categories',
                            'POST',
                            { name: str(d, 'name') }
                        );

                        await cats.refresh();
                    }}>
                        <Field label="Nova categoria">
                            <input name="name" required/>
                        </Field>
                    </Form>

                    <Table
                        rows={cats.data}
                        columns={[
                            col('id', 'Nº'),
                            col('name', 'Nome')
                        ]}
                    />
                </Panel>
            )}

            {tab === 'Promoções' && (
                <Panel title="Promoções programadas">
                    <Form submit={async d => {
                        const productId = Number(str(d, 'product_id'));
                        if (!Number.isSafeInteger(productId) || productId <= 0) {
                            throw new Error('Selecione um produto da lista.');
                        }
                        await api(
                            '/api/admin/promotions',
                            'POST',
                            {
                                product_id: productId,
                                name: str(d, 'name'),
                                price: cents(str(d, 'price')),
                                starts: str(d, 'starts'),
                                ends: nullable(d, 'ends')
                            }
                        );

                        await promos.refresh();
                        await data.refresh();
                    }}>
                        <div className="fields">
                            <ProductAutocomplete name="product_id"/>

                            <Field label="Nome">
                                <input name="name" required/>
                            </Field>

                            <Field label="Preço promocional (R$)">
                                <input
                                    name="price"
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    required
                                />
                            </Field>

                            <Field label="Início">
                                <input
                                    name="starts"
                                    type="date"
                                    defaultValue={today()}
                                    required
                                />
                            </Field>

                            <Field label="Fim (vazio = indeterminado)">
                                <input name="ends" type="date"/>
                            </Field>
                        </div>

                        <p className="notice">
                            Uma nova promoção substitui a anterior
                            imediatamente. O histórico é preservado.
                        </p>
                    </Form>

                    <Table
                        rows={promos.data}
                        columns={[
                            col('product', 'Produto'),
                            col('name', 'Promoção'),
                            cashCol('price', 'Preço'),
                            dateCol('starts', 'Início'),
                            dateCol('ends', 'Fim'),
                            {
                                key: 'active',
                                label: 'Regra',
                                render: r => r.active
                                    ? 'Vigente/programada'
                                    : 'Substituída'
                            }
                        ]}
                    />
                </Panel>
            )}

            {tab === 'Importação' && (
                <ImportProducts done={() => void data.refresh()}/>
            )}

            {modal === 'edit' && (
                <Modal
                    title={p ? 'Editar produto' : 'Cadastrar produto'}
                    close={() => setModal(null)}
                >
                    <ProductForm
                        product={p}
                        done={() => {
                            setModal(null);
                            void data.refresh();
                        }}
                    />
                </Modal>
            )}

            {modal === 'detail' && p && (
                <Modal
                    title={`Produto ${p.id} — ${p.name}`}
                    close={() => setModal(null)}
                >
                    <div className="fields">
                        <p>
                            Preço: <b>{money(p.price)}</b>
                        </p>

                        <p>Estoque: {p.stock}</p>

                        {p.cost != null && (
                            <p>
                                Custo: {money(p.cost)}
                                {' · '}
                                Margem bruta estimada: {
                                    ((p.price - p.cost) / p.price * 100)
                                        .toFixed(1)
                                }%
                            </p>
                        )}

                        {p.description && <p>{p.description}</p>}

                        {p.reference && (
                            <p>Referência: {p.reference}</p>
                        )}
                    </div>

                    {p.cost == null && <p className="notice">Custo não informado. A margem não pode ser calculada.</p>}
                    {admin && <Panel title="Fornecedores vinculados">
                        <Table rows={p.suppliers || []} columns={[
                            col('name', 'Fornecedor'), col('phone', 'Telefone / WhatsApp'), col('email', 'E-mail')
                        ]}/>
                        <p>Gerencie os vínculos na aba Fornecedores, em Compras.</p>
                    </Panel>}
                    <Panel title="Histórico de preços">
                        <Table
                            rows={history}
                            columns={[
                                dateCol('at', 'Data'),
                                cashCol('old_price', 'Anterior'),
                                cashCol('new_price', 'Novo'),
                                cashCol('old_cost', 'Custo anterior'),
                                cashCol('new_cost', 'Custo novo'),
                                col('actor', 'Operador')
                            ]}
                        />
                    </Panel>

                    {admin && (
                        <div className="actions">
                            {!!p.active && !p.kit && (
                                <button
                                    type="button"
                                    style={{
                                        background: '#168847',
                                        color: '#ffffff'
                                    }}
                                    onClick={() => setModal('stock-entry')}
                                >
                                    + Entrada de estoque
                                </button>
                            )}

                            <button onClick={() => setModal('edit')}>
                                Editar
                            </button>

                            <button
                                className="secondary"
                                onClick={async () => {
                                    try {
                                        await api(
                                            `/api/admin/products/${p.id}/archive`,
                                            'POST',
                                            { active: !p.active }
                                        );

                                        setModal(null);
                                        await data.refresh();

                                    } catch (e) {
                                        setError((e as Error).message);
                                    }
                                }}
                            >
                                {p.active ? 'Arquivar' : 'Reativar'}
                            </button>

                            <button
                                type="button"
                                style={{
                                    background: '#b91c1c',
                                    color: '#ffffff'
                                }}
                                onClick={() => {
                                    setDeleteError('');
                                    setModal('delete');
                                }}
                            >
                                Excluir permanentemente
                            </button>
                        </div>
                    )}
                </Modal>
            )}

            {modal === 'stock-entry' && p && admin && !!p.active && !p.kit && (
                <StockEntry
                    product={p}
                    close={() => setModal('detail')}
                    done={() => {
                        setModal(null);
                        void data.refresh();
                    }}
                />
            )}

            {modal === 'delete' && p && admin && (
                <Modal
                    title="Excluir produto permanentemente"
                    close={() => {
                        if (!deleting) setModal('detail');
                    }}
                >
                    <p>
                        Você está prestes a excluir o produto:
                    </p>

                    <h2>{p.name}</h2>

                    <p className="error">
                        Esta ação é irreversível.
                        O cadastro e seu histórico de preços
                        serão removidos.
                    </p>

                    <p>
                        Somente produtos sem estoque e sem vínculos
                        comerciais poderão ser excluídos.
                        Produtos com histórico devem ser arquivados.
                    </p>

                    <ErrorText error={deleteError}/>

                    <div className="actions">
                        <button
                            type="button"
                            className="secondary"
                            disabled={deleting}
                            onClick={() => setModal('detail')}
                        >
                            Cancelar
                        </button>

                        <button
                            type="button"
                            disabled={deleting}
                            style={{
                                background: '#b91c1c',
                                color: '#ffffff'
                            }}
                            onClick={() => void deleteProduct()}
                        >
                            {deleting
                                ? 'Excluindo...'
                                : 'Confirmar exclusão'}
                        </button>
                    </div>
                </Modal>
            )}
        </>
    );
}

function ImportProducts({ done }: {
    done: () => void;
}) {
    const [preview, setPreview] = useState<Row | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    return (
        <Panel title="Importação em massa">
            <p>
                Colunas na ordem:
                nome;referencia;preco;custo;estoque;minimo.
                CSV UTF-8 separado por ponto e vírgula
                ou XLSX (primeira aba).
            </p>

            <a
                download="produtos.csv"
                href={
                    'data:text/csv;charset=utf-8,' +
                    encodeURIComponent(
                        'nome;referencia;preco;custo;estoque;minimo\nCaneca;C001;19,90;8,50;20;5\n'
                    )
                }
            >
                Baixar modelo CSV
            </a>

            <Form
                button="Validar arquivo"
                submit={async d => {
                    const f = new FormData();

                    f.append('file', d.get('file')!);

                    setPreview(
                        await api(
                            '/api/admin/import/preview',
                            'POST',
                            f
                        )
                    );
                }}
            >
                <Field label="Arquivo">
                    <input
                        name="file"
                        required
                        type="file"
                        accept=".csv,.xlsx"
                    />
                </Field>
            </Form>

            {preview && (
                <>
                    <p>
                        {preview.rows.length} linhas válidas.
                        {' '}{preview.errors.length} erros.
                    </p>

                    {preview.errors.map((e: string) => (
                        <p className="error" key={e}>
                            {e}
                        </p>
                    ))}

                    <Table
                        rows={preview.rows.slice(0, 100)}
                        columns={[
                            col('name', 'Nome'),
                            col('reference', 'Referência'),
                            cashCol('price', 'Preço'),
                            cashCol('cost', 'Custo'),
                            col('stock', 'Estoque')
                        ]}
                    />

                    <button
                        disabled={
                            busy ||
                            preview.errors.length > 0 ||
                            !preview.rows.length
                        }
                        onClick={async () => {
                            setBusy(true);

                            try {
                                await api(
                                    '/api/admin/import/confirm',
                                    'POST',
                                    preview.rows
                                );

                                setPreview(null);
                                done();

                            } catch (e) {
                                setError((e as Error).message);

                            } finally {
                                setBusy(false);
                            }
                        }}
                    >
                        Confirmar importação
                    </button>

                    <ErrorText error={error}/>
                </>
            )}
        </Panel>
    );
}

export function Stock({ admin }: {
    admin: boolean;
}) {
    const stock = useData<Row[]>('/api/stock', []);
    const moves = useData<Row[]>('/api/stock/moves', []);

    const [tab, setTab] = useState('Estoque atual');
    const [entryProduct, setEntryProduct] = useState<Row | null>(null);
    const [operation, setOperation] = useState<MovementOperation>('IN');
    const [reason, setReason] = useState(movementReasons.IN[0]);
    const [productId, setProductId] = useState('');
    const [qty, setQty] = useState('');
    const [observation, setObservation] = useState('');
    const [success, setSuccess] = useState('');
    const selectedProduct = stock.data.find(p => String(p.id) === productId);
    const quantity = Number(qty);
    const validQuantity = qty.trim() !== '' && Number.isSafeInteger(quantity) &&
        quantity <= 1000000000 && quantity >= (operation === 'COUNT' ? 0 : 1);
    const predictedStock = selectedProduct && validQuantity
        ? operation === 'COUNT' ? quantity
            : Number(selectedProduct.stock) + (operation === 'IN' ? quantity : -quantity)
        : null;

    return (
        <>
            <Heading
                title="Estoque"
                subtitle="Saldo atual, entradas, perdas, retiradas e conferência física."
            />

            <div className="tabs">
                {[
                    'Estoque atual',
                    'Movimentações',
                    'Movimentar estoque'
                ]
                    .filter(t => admin || t !== 'Movimentar estoque')
                    .map(t => (
                        <button
                            className={t === tab ? 'active' : 'secondary'}
                            key={t}
                            onClick={() => setTab(t)}
                        >
                            {t}
                        </button>
                    ))}
            </div>

            <ErrorText error={stock.error || moves.error}/>

            {tab === 'Estoque atual' && (
                <Panel>
                    <Table
                        rows={stock.data}
                        columns={[
                            col('id', 'Nº'),
                            col('name', 'Produto'),
                            col('stock', 'Saldo'),
                            col('minimum', 'Mínimo'),
                            cashCol('cost', 'Custo'),
                            ...(admin ? [{
                                key: 'entry',
                                label: 'Ações',
                                render: (r: Row) => (
                                    <button
                                        type="button"
                                        style={{
                                            background: '#168847',
                                            color: '#ffffff'
                                        }}
                                        onClick={() => setEntryProduct(r)}
                                    >
                                        + Entrada de estoque
                                    </button>
                                )
                            }] : [])
                        ]}
                    />
                </Panel>
            )}

            {tab === 'Movimentações' && (
                <Panel>
                    <Table
                        rows={moves.data}
                        columns={[
                            dateCol('at', 'Data'),
                            col('name', 'Produto'),
                            { key: 'kind', label: 'Tipo', render: movementLabel },
                            { key: 'delta', label: 'Quantidade', render: r => (
                                <strong style={{ color: Number(r.delta) > 0 ? '#168847' : Number(r.delta) < 0 ? '#b91c1c' : 'inherit' }}>
                                    {Number(r.delta) > 0 ? '+' : ''}{r.delta}
                                </strong>
                            ) },
                            col('reason', 'Motivo'),
                            col('actor', 'Usuário')
                        ]}
                    />
                </Panel>
            )}

            {admin && tab === 'Movimentar estoque' && (
                <Panel title="Registrar movimentação">
                    <p>Selecione o produto e informe o que aconteceu com o estoque.</p>
                    <Form button="Registrar movimentação" submit={async d => {
                        setSuccess('');
                        const id = Number(str(d, 'product_id'));
                        const amount = Number(str(d, 'qty'));
                        const product = stock.data.find(p => Number(p.id) === id);
                        if (!product) throw new Error('Selecione um produto válido.');
                        if (!str(d, 'qty') || !Number.isSafeInteger(amount) ||
                            amount > 1000000000 || amount < (operation === 'COUNT' ? 0 : 1)) {
                            throw new Error('Informe uma quantidade inteira válida.');
                        }
                        if (operation === 'OUT' && amount > Number(product.stock)) {
                            throw new Error('A quantidade supera o estoque disponível.');
                        }
                        await api('/api/admin/stock', 'POST', {
                            product_id: id,
                            kind: movementKind(operation, reason),
                            qty: amount,
                            reason: movementReason(operation, reason, str(d, 'observation'))
                        });
                        await Promise.all([stock.refresh(), moves.refresh()]);
                        setSuccess(operation === 'COUNT' && amount === Number(product.stock)
                            ? 'Conferência registrada. O saldo não precisou ser alterado.'
                            : 'Movimentação registrada com sucesso.');
                        setQty('');
                        setObservation('');
                    }}>
                        <div className="fields">
                            <Field label="Produto *">
                                <select name="product_id" required value={productId}
                                    onChange={e => { setProductId(e.target.value); setSuccess(''); }}>
                                    <option value="">Selecione</option>
                                    {stock.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </Field>
                            <Field label="Tipo de movimentação">
                                <select value={operation} onChange={e => {
                                    const next = e.target.value as MovementOperation;
                                    setOperation(next);
                                    setReason(movementReasons[next][0]);
                                    setQty('');
                                    setSuccess('');
                                }}>
                                    <option value="IN">Entrada de mercadoria</option>
                                    <option value="OUT">Saída de mercadoria</option>
                                    <option value="COUNT">Conferência física</option>
                                </select>
                            </Field>
                            <Field label={operation === 'COUNT' ? 'Quantidade contada *' : 'Quantidade *'}>
                                <input name="qty" type="number" min={operation === 'COUNT' ? 0 : 1}
                                    max="1000000000" step="1" required value={qty}
                                    onChange={e => { setQty(e.target.value); setSuccess(''); }}/>
                            </Field>
                            <Field label="Motivo">
                                <select value={reason} onChange={e => setReason(e.target.value)}>
                                    {movementReasons[operation].map(r => <option key={r}>{r}</option>)}
                                </select>
                            </Field>
                            <Field label="Observação (opcional)">
                                <textarea name="observation" maxLength={450} value={observation}
                                    placeholder="Detalhes adicionais, se necessário"
                                    onChange={e => setObservation(e.target.value)}/>
                            </Field>
                        </div>
                        {selectedProduct && <div className="fields">
                            <p>Estoque atual: <b>{selectedProduct.stock}</b></p>
                            {predictedStock !== null && <p>Estoque previsto: <b style={{ color: predictedStock < 0 ? '#b91c1c' : '#168847' }}>{predictedStock}</b></p>}
                        </div>}
                        {predictedStock !== null && predictedStock < 0 &&
                            <p className="error">Estoque insuficiente para esta saída.</p>}
                        <p className="notice">{operation === 'COUNT'
                            ? 'Informe o total de unidades que contou fisicamente. O sistema ajustará apenas a diferença.'
                            : 'A operação altera somente o estoque, sem registrar compra, venda ou devolução financeira.'}</p>
                    </Form>
                    {success && <p role="status" style={{ color: '#168847' }}>{success}</p>}
                </Panel>
            )}

            {admin && entryProduct && (
                <StockEntry
                    product={entryProduct}
                    close={() => setEntryProduct(null)}
                    done={() => {
                        setEntryProduct(null);
                        void stock.refresh();
                        void moves.refresh();
                    }}
                />
            )}
        </>
    );
}
