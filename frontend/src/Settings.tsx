import { useState } from 'react';
import { api, type Row, money } from './api';
import { Heading, Panel, Table, col, dateCol, cashCol, Field, Form, Modal, useData, str, nullable, ErrorText } from './ui';

export function Settings({ training = false }: { training?: boolean }) {
    const [tab, setTab] = useState('Geral');

    const settings = useData<Row[]>('/api/settings', []);
    const terminals = useData<Row[]>('/api/terminals', []);
    const backup = useData<Row>('/api/admin/backup', {});
    const users = useData<Row[]>('/api/admin/users', []);
    const audit = useData<Row[]>('/api/admin/audit', []);
    const status = useData<Row>('/api/status', {});

    const [msg, setMsg] = useState('');
    const [error, setError] = useState('');

    const value = (k: string) =>
        settings.data.find(r => r.key === k)?.value || '';

    return (
        <>
            <Heading
                title="Configurações"
                subtitle="Loja, pagamentos, usuários, backup e impressão."
            />

            <div className="tabs">
                {['Geral', 'Pagamentos', 'Usuários', 'Auditoria', 'Backup', 'Impressão'].map(t => (
                    <button
                        className={tab === t ? 'active' : 'secondary'}
                        key={t}
                        onClick={() => setTab(t)}
                    >
                        {t}
                    </button>
                ))}
            </div>

            <ErrorText error={error} />

            {msg && <p className="notice">{msg}</p>}

            {tab === 'Geral' && (
                <Panel title="Preferências">
                    <Form key={settings.data.length} submit={async (d) => {
                        await api('/api/admin/settings', 'PUT', {
                            store_name: str(d, 'store_name'),
                            cnpj: str(d, 'cnpj'),
                            alert_days: str(d, 'alert_days')
                        });

                        await settings.refresh();
                        setMsg('Preferências salvas');
                    }}>
                        <div className="fields">
                            <Field label="Nome da loja">
                                <input
                                    name="store_name"
                                    required
                                    defaultValue={value('store_name')}
                                />
                            </Field>

                            <Field label="CNPJ">
                                <input
                                    name="cnpj"
                                    defaultValue={value('cnpj')}
                                />
                            </Field>

                            <Field label="Antecedência de alertas (dias)">
                                <input
                                    name="alert_days"
                                    type="number"
                                    min="0"
                                    max="99"
                                    defaultValue={value('alert_days') || '5'}
                                />
                            </Field>
                        </div>
                    </Form>

                    <p>
                        Versão 1.0 · Windows · Banco local ·
                        Espaço livre: {
                            Math.round((status.data.freeBytes || 0) / 1024 / 1024)
                        } MB
                    </p>

                    <p>{backup.data.clock || 'Horário ainda não conferido'}</p>
                </Panel>
            )}

            {tab === 'Pagamentos' && (
                <Panel title="Maquininhas">
                    <p className="notice">
                        Integração real pendente de equipamento e credenciamento.
                        {training
                            ? 'Modo manual e simulador disponíveis para treinamento.'
                            : 'Pagamento manual disponível até a integração com a operadora.'}
                    </p>

                    <Form submit={async (d) => {
                        await api('/api/admin/terminals', 'POST', {
                            name: str(d, 'name'),
                            provider: str(d, 'provider'),
                            serial: nullable(d, 'serial')
                        });

                        await terminals.refresh();
                    }}>
                        <div className="fields">
                            <Field label="Nome do terminal">
                                <input
                                    name="name"
                                    required
                                    placeholder="Maquininha 01"
                                />
                            </Field>

                            <Field label="Operadora">
                                <input
                                    name="provider"
                                    required
                                    placeholder="Ton"
                                />
                            </Field>

                            <Field label="Número de série (opcional)">
                                <input name="serial" />
                            </Field>
                        </div>
                    </Form>

                    <Table
                        rows={terminals.data}
                        columns={[
                            col('name', 'Nome'),
                            col('provider', 'Operadora'),
                            col('serial', 'Série'),
                            {
                                key: 'active',
                                label: 'Situação',
                                render: r => r.active
                                    ? 'Cadastrada — manual'
                                    : 'Arquivada'
                            }
                        ]}
                        onSelect={async (r) => {
                            if (!r.active || !window.confirm('Arquivar terminal?'))
                                return;

                            try {
                                await api(
                                    `/api/admin/terminals/${r.id}/archive`,
                                    'POST'
                                );

                                await terminals.refresh();
                            } catch (e) {
                                setError((e as Error).message);
                            }
                        }}
                    />
                </Panel>
            )}

            {tab === 'Usuários' && (
                <Panel title="Usuários e perfis">
                    <Form submit={async (d) => {
                        await api('/api/admin/users', 'POST', {
                            username: str(d, 'username'),
                            password: str(d, 'password'),
                            role: str(d, 'role')
                        });

                        await users.refresh();
                    }}>
                        <div className="fields">
                            <Field label="Usuário">
                                <input
                                    name="username"
                                    required
                                    minLength={3}
                                />
                            </Field>

                            <Field label="Senha">
                                <input
                                    name="password"
                                    required
                                    type="password"
                                    minLength={10}
                                />
                            </Field>

                            <Field label="Perfil">
                                <select name="role">
                                    <option value="OPERATOR">Operador</option>
                                    <option value="ADMIN">Administrador</option>
                                </select>
                            </Field>
                        </div>
                    </Form>

                    <Table
                        rows={users.data}
                        columns={[
                            col('username', 'Usuário'),
                            col('role', 'Perfil'),
                            col('active', 'Ativo')
                        ]}
                    />

                    <p>
                        Administrador altera cadastros e configurações.
                        Operador registra vendas, devoluções e caixa.
                    </p>
                </Panel>
            )}

            {tab === 'Auditoria' && (
                <Panel title="Registro de operações">
                    <Table
                        rows={audit.data}
                        columns={[
                            dateCol('at', 'Data'),
                            col('actor', 'Usuário'),
                            col('action', 'Ação'),
                            col('detail', 'Detalhe')
                        ]}
                    />
                </Panel>
            )}

            {tab === 'Backup' && (
                <Panel title="Backup e restauração">
                    <p>
                        Local: {backup.data.local || '—'} ·
                        Nuvem: {backup.data.remote || '—'}
                    </p>

                    <p>
                        Último local: {backup.data.lastLocal || '—'} ·
                        Último envio nesta sessão: {backup.data.lastRemote || '—'}
                    </p>

                    <div className="actions">
                        <button onClick={async () => {
                            try {
                                await api('/api/admin/backup', 'POST');
                                await backup.refresh();
                                setMsg('Backup local concluído');
                            } catch (e) {
                                setError((e as Error).message);
                            }
                        }}>
                            Fazer backup agora
                        </button>

                        <button
                            className="secondary"
                            onClick={() => void backup.refresh()}
                        >
                            Atualizar status
                        </button>
                    </div>

                    <Table
                        rows={backup.data.files || []}
                        columns={[
                            col('name', 'Arquivo criptografado'),
                            {
                                key: 'sent',
                                label: 'Nuvem',
                                render: r => r.sent ? 'Enviado' : 'Pendente'
                            }
                        ]}
                    />

                    <p>
                        Restaure somente com aplicativo fechado, usando o
                        comando do manual e a chave backup.key.
                        Guarde a chave separadamente.
                    </p>
                </Panel>
            )}

            {tab === 'Impressão' && (
                <Panel title="Comprovantes não fiscais">
                    <p>
                        A impressão é opcional. Instale a impressora no Windows,
                        selecione-a no diálogo de impressão e escolha o tamanho
                        de papel. O histórico permite reimprimir.
                    </p>

                    <button onClick={() => window.print()}>
                        Testar diálogo de impressão
                    </button>
                </Panel>
            )}
        </>
    );
}

export function Fiscal() {
    const docs = useData<Row[]>('/api/admin/fiscal', []);
    const sales = useData<Row[]>('/api/sales?status=COMPLETED', []);

    return (
        <>
            <Heading
                title="Fiscal"
                subtitle="Preparação para NFC-e e histórico de testes."
            />

            <Panel title="Emissão real não ativada">
                <p className="notice">
                    A simulação não emite nota fiscal, não gera XML válido
                    e não se comunica com a SEFAZ.
                    Consulte o contador e conclua a homologação antes
                    de usar comercialmente.
                </p>

                <Form
                    submit={async (d) => {
                        await api(
                            `/api/admin/fiscal/${Number(str(d, 'sale'))}/simulate`,
                            'POST'
                        );

                        await docs.refresh();
                    }}
                    button="Simular documento (treinamento)"
                >
                    <Field label="Venda">
                        <select name="sale" required>
                            <option value="">Selecione</option>

                            {sales.data.map(r => (
                                <option key={r.id} value={r.id}>
                                    #{r.id} · {money(r.total)}
                                </option>
                            ))}
                        </select>
                    </Field>
                </Form>

                <Table
                    rows={docs.data}
                    columns={[
                        col('sale_id', 'Venda'),
                        col('status', 'Status'),
                        col('environment', 'Ambiente'),
                        col('protocol', 'Referência de teste'),
                        dateCol('at', 'Data')
                    ]}
                />
            </Panel>
        </>
    );
}

export function Notifications() {
    const accounts = useData<Row[]>('/api/admin/alerts', []);
    const stock = useData<Row[]>('/api/stock', []);
    const status = useData<Row>('/api/status', {});
    const backup = useData<Row>('/api/admin/backup', {});

    return (
        <>
            <Heading
                title="Notificações"
                subtitle="Atenção ao estoque, contas e funcionamento."
            />

            <Panel title="Contas próximas do vencimento ou vencidas">
                <Table
                    rows={accounts.data}
                    columns={[
                        col('description', 'Conta'),
                        dateCol('due', 'Vencimento'),
                        cashCol('amount', 'Valor')
                    ]}
                />
            </Panel>

            <Panel title="Estoque baixo">
                <Table
                    rows={stock.data.filter(r =>
                        r.stock === 0 ||
                        r.minimum != null && r.stock <= r.minimum
                    )}
                    columns={[
                        col('name', 'Produto'),
                        col('stock', 'Saldo'),
                        col('minimum', 'Mínimo')
                    ]}
                />
            </Panel>

            <Panel title="Sistema">
                <p>
                    {(status.data.freeBytes ?? Infinity) < 1024 ** 3
                        ? 'Atenção: menos de 1 GB livre.'
                        : 'Espaço em disco verificado.'}
                </p>

                <p>{backup.data.local} · {backup.data.remote}</p>
                <p>{backup.data.clock}</p>
            </Panel>
        </>
    );
}