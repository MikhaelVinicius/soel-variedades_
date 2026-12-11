import { useState, useEffect, useMemo, useRef, useId } from 'react';
import { api, type Row } from './api';

type Props = {
    name?: string;
    label?: string;
    includeKits?: boolean;
};

function normalize(value: unknown): string {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function ProductAutocomplete({
    name = 'product_id',
    label = 'Produto',
    includeKits = true
}: Props) {
    const [products, setProducts] = useState<Row[]>([]);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<Row | null>(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const activeOption = useRef<HTMLButtonElement>(null);
    const id = useId();

    useEffect(() => {
        let alive = true;
        api<Row[]>('/api/products/options')
            .then(rows => {
                if (alive) setProducts(rows);
            })
            .catch(e => {
                if (alive) setError(e.message);
            })
            .finally(() => {
                if (alive) setLoading(false);
            });
        return () => { alive = false; };
    }, []);

    const filtered = useMemo(() => {
        const terms = normalize(query).split(/\s+/).filter(Boolean);
        return products
            .filter(p => includeKits || !p.kit)
            .filter(p => {
                const searchable = normalize(`${p.name} ${p.reference ?? ''} ${p.id}`);
                return terms.every(term => searchable.includes(term));
            })
            .sort((a, b) => String(a.name).localeCompare(
                String(b.name), 'pt-BR', { sensitivity: 'base' }
            ));
    }, [products, query, includeKits]);

    const results = filtered.slice(0, 30);
    const showResults = open && !loading && !error;

    useEffect(() => {
        input.current?.setCustomValidity(
            query && !selected ? 'Selecione um produto da lista.' : ''
        );
    }, [query, selected]);

    useEffect(() => {
        if (showResults) activeOption.current?.scrollIntoView({ block: 'nearest' });
    }, [active, showResults]);

    function choose(product: Row) {
        setSelected(product);
        setQuery(String(product.name));
        setOpen(false);
        setActive(0);
        input.current?.setCustomValidity('');
    }

    return (
        <div className="field">
            <label htmlFor={id}>{label}</label>
            <input
                ref={input}
                id={id}
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showResults}
                aria-controls={showResults ? `${id}-results` : undefined}
                aria-activedescendant={
                    showResults && results[active] ? `${id}-option-${active}` : undefined
                }
                autoComplete="off"
                required
                placeholder="Digite o nome ou referência..."
                value={query}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onChange={e => {
                    setQuery(e.target.value);
                    setSelected(null);
                    setActive(0);
                    setOpen(true);
                    e.currentTarget.setCustomValidity(
                        e.target.value ? 'Selecione um produto da lista.' : ''
                    );
                }}
                onKeyDown={e => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setOpen(true);
                        setActive(i => open ? Math.min(i + 1, Math.max(0, results.length - 1)) : 0);
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setOpen(true);
                        setActive(i => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && showResults && results[active]) {
                        e.preventDefault();
                        choose(results[active]);
                    } else if (e.key === 'Escape') {
                        setOpen(false);
                    }
                }}
            />
            <input type="hidden" name={name} value={selected?.id ?? ''}/>
            {selected && (
                <small style={{ color: '#168847' }}>
                    ✓ Produto selecionado
                    {selected.reference ? ` · Ref.: ${selected.reference}` : ''}
                </small>
            )}
            {loading && <small>Carregando produtos...</small>}
            {error && <small role="alert" style={{ color: '#b91c1c' }}>{error}</small>}
            {showResults && (
                <div
                    id={`${id}-results`}
                    role="listbox"
                    aria-label="Produtos encontrados"
                    style={{
                        border: '1px solid #dddddd',
                        borderRadius: 8,
                        background: '#ffffff',
                        maxHeight: 240,
                        overflowY: 'auto',
                        boxShadow: '0 4px 12px #00000015'
                    }}
                >
                    {results.length === 0 && <p style={{ padding: 12 }}>Nenhum produto encontrado.</p>}
                    {results.map((p, index) => (
                        <button
                            key={p.id}
                            ref={index === active ? activeOption : undefined}
                            id={`${id}-option-${index}`}
                            type="button"
                            role="option"
                            aria-selected={selected?.id === p.id}
                            tabIndex={-1}
                            onMouseDown={e => e.preventDefault()}
                            onMouseEnter={() => setActive(index)}
                            onClick={() => choose(p)}
                            style={{
                                display: 'block',
                                width: '100%',
                                textAlign: 'left',
                                background: index === active ? '#fff1df' : '#ffffff',
                                color: '#181818',
                                border: 0,
                                borderBottom: '1px solid #eeeeee',
                                borderRadius: 0,
                                padding: '10px 12px'
                            }}
                        >
                            <strong>{p.name}</strong>
                            <div style={{ fontSize: 12, color: '#666666', marginTop: 4 }}>
                                Nº {p.id}
                                {p.reference ? ` · Ref.: ${p.reference}` : ''}
                                {p.kit ? ' · Kit' : ''}
                            </div>
                        </button>
                    ))}
                    {filtered.length > 30 && (
                        <small style={{ display: 'block', padding: 10, color: '#666666' }}>
                            Continue digitando para refinar a busca.
                        </small>
                    )}
                </div>
            )}
        </div>
    );
}
