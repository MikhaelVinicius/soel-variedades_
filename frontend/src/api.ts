export type Row = Record<string, any>;

export async function api<T = any>(
    path: string,
    method = 'GET',
    body?: unknown
): Promise<T> {

    const headers: Record<string, string> = {};

    if (method !== 'GET') {
        const r = await fetch('/api/csrf', {
            credentials: 'same-origin'
        });

        if (!r.ok)
            throw Error('Falha de segurança. Entre novamente.');

        headers['X-XSRF-TOKEN'] = (await r.json()).token;
    }

    let payload: BodyInit | undefined;

    if (
        body instanceof FormData ||
        body instanceof URLSearchParams
    ) {
        payload = body;
    } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }

    const r = await fetch(path, {
        method,
        headers,
        body: payload,
        credentials: 'same-origin'
    });

    if (!r.ok) {
        let error = 'Não foi possível concluir a operação.';

        try {
            const j = await r.json();
            error = j.detail || j.message || error;
        } catch { }

        if (r.status === 401 && path !== '/login')
            window.dispatchEvent(new Event('soel-session'));

        throw Error(
            r.status === 401
                ? 'Credenciais inválidas ou sessão expirada.'
                : error
        );
    }

    return r.status === 204
        ? undefined as T
        : await r.json();
}

export const money = (v: unknown) =>
    v == null
        ? 'Não informado'
        : (Number(v) / 100).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        });

export function cents(v: string) {
    const n = Number(v.replace(',', '.'));

    if (!v.trim() || !Number.isFinite(n) || n < 0)
        throw Error('Valor monetário inválido');

    return Math.round(n * 100);
}

export const today = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Recife',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

export const key = () => crypto.randomUUID();

export const methods = [
    ['CASH', 'Dinheiro'],
    ['PIX', 'Pix'],
    ['DEBIT', 'Débito'],
    ['CREDIT', 'Crédito']
];

export const methodName = (v: string) =>
    methods.find(m => m[0] === v)?.[1] || v;