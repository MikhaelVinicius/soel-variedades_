import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';

import {
    House,
    ShoppingCart,
    Package,
    Layers,
    Truck,
    Wallet,
    ChartNoAxesColumn,
    Settings as SettingsIcon,
    Bell,
    FileCheck,
    Search,
    LogOut,
    CircleHelp,
    Calculator as CashIcon
} from 'lucide-react';

import { api, money, type Row } from './api';

import {
    Field, Form, Modal, Panel, Table,
    col, cashCol, str, useData, ErrorText
} from './ui';

import { Products, Stock } from './Catalog';
import { Sales } from './Sales';
import { Dashboard, Cash, Finance, Purchases, Reports } from './Finance';
import { Settings, Fiscal, Notifications } from './Settings';

import './style.css';

const menu = [
    { name: 'Visão Geral', icon: House, admin: false },
    { name: 'Vendas', icon: ShoppingCart, admin: false },
    { name: 'Produtos', icon: Package, admin: false },
    { name: 'Estoque', icon: Layers, admin: false },
    { name: 'Compras', icon: Truck, admin: true },
    { name: 'Caixa', icon: CashIcon, admin: false },
    { name: 'Financeiro', icon: Wallet, admin: true },
    { name: 'Relatórios', icon: ChartNoAxesColumn, admin: true },
    { name: 'Fiscal', icon: FileCheck, admin: true },
    { name: 'Notificações', icon: Bell, admin: true },
    { name: 'Configurações', icon: SettingsIcon, admin: true }
];

function App() {
    const [me, setMe] = useState<Row | null>(null);
    const [loading, setLoading] = useState(true);
    const [setup, setSetup] = useState(false);
    const [error, setError] = useState('');

    async function boot() {
        try {
            setSetup((await api('/api/setup')).required);

            try {
                setMe(await api('/api/me'));
            } catch {
                setMe(null);
            }
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void boot();

        const expire = () => setMe(null);

        window.addEventListener('soel-session', expire);

        return () =>
            window.removeEventListener('soel-session', expire);
    }, []);

    if (loading)
        return (
            <div className="login">
                <Panel>Carregando Soel Variedades...</Panel>
            </div>
        );

    if (!me)
        return (
            <div className="login">
                <Panel>
                    <img
                        className="login-logo"
                        src="/logo.png"
                        alt="Soel Variedades"
                    />

                    <h1>
                        {setup ? 'Primeiro acesso' : 'Entrar no sistema'}
                    </h1>

                    <p>
                        {setup ? 'Crie a conta administrativa.' : 'Gestão Comercial'}
                    </p>

                    <ErrorText error={error} />

                    <Form
                        button={setup ? 'Criar administrador' : 'Entrar'}
                        submit={async (d) => {
                            const username = str(d, 'username');
                            const password = str(d, 'password');

                            if (setup) {
                                await api('/api/setup', 'POST', {
                                    username,
                                    password
                                });

                                setSetup(false);
                            }

                            await api(
                                '/login',
                                'POST',
                                new URLSearchParams({ username, password })
                            );

                            setMe(await api('/api/me'));
                        }}
                    >
                        <Field label="Usuário">
                            <input
                                name="username"
                                autoComplete="username"
                                required
                                autoFocus
                            />
                        </Field>

                        <Field label="Senha">
                            <input
                                name="password"
                                type="password"
                                autoComplete={
                                    setup ? 'new-password' : 'current-password'
                                }
                                required
                                minLength={setup ? 10 : 1}
                            />
                        </Field>
                    </Form>
                </Panel>
            </div>
        );

    return (
        <Shell
            me={me}
            logout={async () => {
                await api('/logout', 'POST');
                setMe(null);
            }}
        />
    );
}

function Shell({ me, logout }: {
    me: Row;
    logout: () => Promise<void>;
}) {
    const [page, setPage] = useState('Visão Geral');
    const [selected, setSelected] = useState<number>();
    const [search, setSearch] = useState(false);
    const [q, setQ] = useState('');
    const [results, setResults] = useState<Row>({});
    const [error, setError] = useState('');

    const admin = me.role === 'ADMIN';

    const status = useData<Row>('/api/status', {});
    const training = status.data.training === true;
    const homologation = status.data.homologation === true;
    const visibleMenu = menu.filter(m =>
        (admin || !m.admin) && (m.name !== 'Fiscal' || training)
    );

    const backup = useData<Row>(
        admin ? '/api/admin/backup' : '/api/status',
        {}
    );

    function go(p: string, id?: number) {
        setSelected(id);
        setPage(p);
        setSearch(false);
    }

    useEffect(() => {
        const timer = setInterval(() => {
            void status.refresh();
            void backup.refresh();
        }, 30000);

        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'F10') {
                e.preventDefault();
                go('Vendas');
            }

            if (e.ctrlKey && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setSearch(true);
            }

            if (e.key === 'Escape')
                setSearch(false);
        };

        window.addEventListener('keydown', handler);

        return () =>
            window.removeEventListener('keydown', handler);
    }, []);

    return (
        <div className="shell">
            <aside>
                <img
                    className="logo"
                    src="/logo.png"
                    alt="Soel Variedades"
                />

                <nav>
                    {visibleMenu.map(m => (
                        <button
                            key={m.name}
                            className={page === m.name ? 'nav active' : 'nav'}
                            onClick={() => go(m.name)}
                        >
                            <m.icon size={21} />

                            <span>
                                {m.name === 'Vendas' ? 'Vendas (PDV)' : m.name}
                            </span>

                            {m.name === 'Vendas' && <kbd>F10</kbd>}
                        </button>
                    ))}
                </nav>

                <div className="sidebar-footer">
                    <strong>Soel Variedades</strong>
                    <small>Gestão Comercial v1.0</small>
                </div>
            </aside>

            <div className="workspace">
                <header>
                    <span>
                        <b>Soel Variedades</b> › Gestão Comercial
                    </span>

                    <div className="header-tools">
                        <button
                            className="secondary"
                            onClick={() => setSearch(true)}
                        >
                            <Search size={16} />
                            Buscar <kbd>Ctrl K</kbd>
                        </button>

                        <span className={'status ' + (
                            backup.data.remote === 'OK' ? 'green' : 'amber'
                        )}>
                            {backup.data.remote === 'OK'
                                ? 'Backup enviado'
                                : 'Backup local / pendente'}
                        </span>

                        {admin && (
                            <button
                                className="icon"
                                aria-label="Notificações"
                                onClick={() => go('Notificações')}
                            >
                                <Bell />
                            </button>
                        )}

                        <span className="avatar">
                            {me.username[0].toUpperCase()}
                        </span>

                        <span>{me.username}</span>

                        <button
                            className="icon"
                            aria-label="Sair"
                            onClick={() => void logout().catch(e =>
                                setError(e.message)
                            )}
                        >
                            <LogOut />
                        </button>
                    </div>
                </header>

                <main>
                    {training && (
                        <p className="notice">
                            <b>AMBIENTE DE TREINAMENTO</b> —
                            dados separados e sem integração real.
                        </p>
                    )}

                    {homologation && (
                        <p className="notice">
                            <b>HOMOLOGAÇÃO DE PRODUÇÃO</b> — dados de teste separados.
                            Não realize cobranças reais.
                        </p>
                    )}

                    <ErrorText error={error} />

                    {(status.data.freeBytes ?? Infinity) < 1024 ** 3 && (
                        <p className="error">
                            Atenção: espaço em disco insuficiente.
                            Libere espaço antes de continuar.
                        </p>
                    )}

                    {page === 'Visão Geral' && (
                        <Dashboard admin={admin} go={go} />
                    )}

                    {page === 'Vendas' && (
                        <Sales
                            key={selected ?? 'default'}
                            selected={selected}
                            training={training}
                            homologation={homologation}
                        />
                    )}

                    {page === 'Produtos' && (
                        <Products
                            key={selected ?? 'default'}
                            admin={admin}
                            selected={selected}
                        />
                    )}

                    {page === 'Estoque' && (
                        <Stock admin={admin} />
                    )}

                    {page === 'Compras' && admin && (
                        <Purchases />
                    )}

                    {page === 'Caixa' && (
                        <Cash />
                    )}

                    {page === 'Financeiro' && admin && (
                        <Finance />
                    )}

                    {page === 'Relatórios' && admin && (
                        <Reports />
                    )}

                    {page === 'Fiscal' && admin && training && (
                        <Fiscal />
                    )}

                    {page === 'Notificações' && admin && (
                        <Notifications />
                    )}

                    {page === 'Configurações' && admin && (
                        <Settings training={training} />
                    )}
                </main>
            </div>

            {search && (
                <Modal
                    title="Pesquisa global"
                    close={() => setSearch(false)}
                >
                    <Form
                        button="Buscar"
                        submit={async () => setResults(
                            await api(`/api/search?q=${encodeURIComponent(q)}`)
                        )}
                    >
                        <Field label="Produto, referência, venda ou fornecedor">
                            <input
                                value={q}
                                onChange={e => setQ(e.target.value)}
                                autoFocus
                                required
                            />
                        </Field>
                    </Form>

                    <Panel title="Produtos">
                        <Table
                            rows={results.products || []}
                            columns={[
                                col('id', 'Nº'),
                                col('name', 'Nome'),
                                cashCol('price', 'Preço')
                            ]}
                            onSelect={r => go('Produtos', r.id)}
                        />
                    </Panel>

                    <Panel title="Vendas">
                        <Table
                            rows={results.sales || []}
                            columns={[
                                col('id', 'Nº'),
                                cashCol('total', 'Valor'),
                                col('status', 'Situação')
                            ]}
                            onSelect={r => go('Vendas', r.id)}
                        />
                    </Panel>

                    {admin && (
                        <Panel title="Fornecedores">
                            <Table
                                rows={results.suppliers || []}
                                columns={[
                                    col('id', 'Nº'),
                                    col('name', 'Nome')
                                ]}
                                onSelect={() => go('Compras')}
                            />
                        </Panel>
                    )}

                    <Panel title="Atalhos">
                        {visibleMenu.filter(m =>
                            m.name.toLowerCase().includes(q.toLowerCase())
                        ).map(m => (
                            <button
                                className="secondary"
                                key={m.name}
                                onClick={() => go(m.name)}
                            >
                                {m.name}
                            </button>
                        ))}
                    </Panel>
                </Modal>
            )}
        </div>
    );
}

createRoot(document.getElementById('root')!).render(<App />);