import {
    useState,
    useEffect,
    type ReactNode,
    type FormEvent
} from 'react';

import { api, money, type Row } from './api';
import { Info, X } from 'lucide-react';

export function useData<T = any>(path: string, initial: T) {
    const [data, setData] = useState<T>(initial);
    const [error, setError] = useState('');

    const refresh = () =>
        api<T>(path)
            .then(setData)
            .catch(e => setError(e.message));

    useEffect(() => {
        let alive = true;

        api<T>(path)
            .then(v => alive && setData(v))
            .catch(e => alive && setError(e.message));

        return () => {
            alive = false;
        };
    }, [path]);

    return { data, error, refresh };
}

export function Help({ children }: {
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);

    return (
        <span className="help">
            <button
                type="button"
                className="icon"
                aria-label="Explicação"
                onClick={() => setOpen(!open)}
            >
                <Info size={16} />
            </button>

            {open && (
                <span role="note" className="tooltip">
                    {children}
                </span>
            )}
        </span>
    );
}

export function Heading({ title, subtitle, actions }: {
    title: string;
    subtitle?: string;
    actions?: ReactNode;
}) {
    return (
        <div className="heading">
            <div>
                <h1>{title}</h1>
                <p>{subtitle}</p>
            </div>

            <div className="actions">{actions}</div>
        </div>
    );
}

export function Panel({ title, children }: {
    title?: string;
    children: ReactNode;
}) {
    return (
        <section className="panel">
            {title && <h2>{title}</h2>}
            {children}
        </section>
    );
}

export function Kpi({
    title,
    value,
    tone = 'orange',
    children
}: {
    title: string;
    value: ReactNode;
    tone?: string;
    children?: ReactNode;
}) {
    return (
        <section className={'kpi ' + tone}>
            <span>{title}</span>
            <strong>{value}</strong>
            {children && <small>{children}</small>}
        </section>
    );
}

export type Column = {
    key: string;
    label: string;
    render?: (r: Row) => ReactNode;
};

export function Table({ rows, columns, onSelect }: {
    rows: Row[];
    columns: Column[];
    onSelect?: (r: Row) => void;
}) {
    return (
        <div className="table-wrap">
            <table>
                <thead>
                    <tr>
                        {columns.map(c => (
                            <th key={c.key}>{c.label}</th>
                        ))}

                        {onSelect && <th>Ações</th>}
                    </tr>
                </thead>

                <tbody>
                    {rows.map((r, i) => (
                        <tr key={r.id ?? i}>
                            {columns.map(c => (
                                <td key={c.key}>
                                    {c.render
                                        ? c.render(r)
                                        : r[c.key] == null
                                            ? '—'
                                            : String(r[c.key])}
                                </td>
                            ))}

                            {onSelect && (
                                <td>
                                    <button
                                        type="button"
                                        className="secondary"
                                        onClick={() => onSelect(r)}
                                    >
                                        Abrir
                                    </button>
                                </td>
                            )}
                        </tr>
                    ))}

                    {rows.length === 0 && (
                        <tr>
                            <td colSpan={
                                columns.length + (onSelect ? 1 : 0)
                            }>
                                Nenhum registro encontrado.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}

export const col = (key: string, label: string): Column => ({
    key,
    label
});

export const cashCol = (key: string, label: string): Column => ({
    key,
    label,
    render: r => money(r[key])
});

export const dateCol = (key: string, label: string): Column => ({
    key,
    label,
    render: r => r[key]
        ? String(r[key]).length === 10
            ? String(r[key]).split('-').reverse().join('/')
            : new Date(r[key]).toLocaleString('pt-BR', {
                timeZone: 'America/Recife'
            })
        : '—'
});

export function Field({ label, children }: {
    label: ReactNode;
    children: ReactNode;
}) {
    return (
        <label className="field">
            <span>{label}</span>
            {children}
        </label>
    );
}

export function Modal({ title, children, close }: {
    title: string;
    children: ReactNode;
    close: () => void;
}) {
    return (
        <div className="overlay">
            <section
                className="modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
            >
                <div className="modal-header">
                    <h2>{title}</h2>

                    <button
                        className="icon"
                        aria-label="Fechar"
                        onClick={close}
                    >
                        <X />
                    </button>
                </div>

                {children}
            </section>
        </div>
    );
}

export function Form({
    children,
    submit,
    button = 'Salvar'
}: {
    children: ReactNode;
    submit: (d: FormData) => Promise<unknown>;
    button?: string;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function handle(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();

        if (busy)
            return;

        setBusy(true);
        setError('');

        try {
            await submit(new FormData(e.currentTarget));
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={handle} className="form">
            {children}

            {error && (
                <p role="alert" className="error">
                    {error}
                </p>
            )}

            <button disabled={busy} type="submit">
                {busy ? 'Processando...' : button}
            </button>
        </form>
    );
}

export const str = (d: FormData, k: string) =>
    String(d.get(k) ?? '').trim();

export const nullable = (d: FormData, k: string) =>
    str(d, k) || null;

export const optNum = (d: FormData, k: string) =>
    str(d, k) ? Number(str(d, k)) : null;

export async function action(
    path: string,
    body?: unknown,
    method = 'POST'
) {
    return api(path, method, body);
}

export function ErrorText({ error }: {
    error: string;
}) {
    return error
        ? <p className="error" role="alert">{error}</p>
        : null;
}