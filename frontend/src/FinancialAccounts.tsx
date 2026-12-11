import { useState } from 'react';
import { api, cents, money, methods, methodName, today, type Row } from './api';
import { Panel, Table, col, cashCol, dateCol, Field, Form, Modal, useData, str, nullable, ErrorText } from './ui';

function AccountFields({ account }: { account?: Row }) {
    return <div className="fields">
        <Field label="Descrição"><input name="description" required maxLength={500} defaultValue={account?.description??''}/></Field>
        <Field label="Categoria"><input name="category" defaultValue={account?.category??''}/></Field>
        <Field label="Classificação"><select name="classification" defaultValue={account?.classification??'OPERATING'}><option value="OPERATING">Operacional</option><option value="INVENTORY">Mercadorias</option><option value="OWNER">Movimentação pessoal</option></select></Field>
        <Field label="Valor (R$)"><input name="amount" type="number" min="0.01" step="0.01" required defaultValue={account?String(account.amount/100):''}/></Field>
        <Field label="Vencimento"><input name="due" type="date" required defaultValue={account?.due??today()}/></Field>
        <label><input type="checkbox" name="recurrence" defaultChecked={!!account?.recurrence}/> Repetir mensalmente</label>
    </div>;
}
function accountBody(d:FormData){return {description:str(d,'description'),category:nullable(d,'category'),classification:str(d,'classification'),amount:cents(str(d,'amount')),due:str(d,'due'),recurrence:d.get('recurrence')==='on'};}
function state(a:Row){return a.cancelled_at?'Cancelada':a.paid_at?'Quitada':a.due<today()?'Vencida':'Em aberto';}
function AccountDetail({ account, close, refresh }: {account:Row;close:()=>void;refresh:()=>Promise<void>}) {
    const [mode,setMode]=useState('detail');
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const events=useData<Row[]>(`/api/admin/accounts/${account.id}/events`,[]);
    const base=`/api/admin/accounts/${account.id}`;
    async function finish(){close();await refresh();}
    return <Modal title={account.description} close={close}>
        <p><b>{money(account.amount)}</b> · Vencimento: {account.due} · {state(account)}</p>
        <ErrorText error={error||events.error}/>
        {!!account.next_created && <p className="notice">Já existe uma próxima ocorrência mensal. Alterações e cancelamentos desta conta não alteram a próxima.</p>}
        {account.cancelled_at ? <p>Cancelada em {new Date(account.cancelled_at).toLocaleString('pt-BR')}. Motivo: {account.cancel_reason}</p> : account.paid_at ? <>
            <p>Quitada em {new Date(account.paid_at).toLocaleString('pt-BR')} · {methodName(account.method)}</p>
            {mode==='reverse'?<Form button="Confirmar estorno" submit={async d=>{
                if(!window.confirm('Confirma o estorno da quitação e a reabertura da conta?'))return;
                await api(`${base}/reverse`,'POST',{reason:str(d,'reason')});await finish();
            }}><Field label="Motivo do estorno"><input name="reason" required maxLength={500}/></Field><p className="notice">Estorno é uma correção do registro interno. Para dinheiro, somente no caixa original ainda aberto. Para Pix/cartão, confirme a reversão real fora do sistema antes de registrar.</p></Form>:<button type="button" className="secondary" onClick={()=>setMode('reverse')}>Estornar quitação</button>}
        </> : <>
            {mode==='edit'?<Form button="Salvar alterações" submit={async d=>{await api(base,'PUT',accountBody(d));await finish();}}><AccountFields account={account}/></Form>:mode==='cancel'?<Form button="Confirmar cancelamento" submit={async d=>{if(!window.confirm('Cancelar esta conta sem movimentar dinheiro?'))return;await api(`${base}/cancel`,'POST',{reason:str(d,'reason')});await finish();}}><Field label="Motivo do cancelamento"><input name="reason" required maxLength={500}/></Field></Form>:<>
                <Form button="Confirmar quitação integral" submit={async d=>{await api(`${base}/settle`,'POST',{method:str(d,'method')});await finish();}}><Field label="Forma"><select name="method">{methods.map(m=><option key={m[0]} value={m[0]}>{m[1]}</option>)}</select></Field></Form>
                <div className="actions">
                    <button type="button" className="secondary" onClick={()=>setMode('edit')}>Editar</button>
                    <button type="button" className="secondary" onClick={()=>setMode('cancel')}>Cancelar conta</button>
                    {!account.next_created && events.data.length===0 && <button type="button" disabled={busy} style={{background:'#b91c1c',color:'#fff'}} onClick={async()=>{
                        if(!window.confirm('Excluir permanentemente esta conta sem histórico?'))return;
                        setBusy(true);setError('');try{await api(base,'DELETE');await finish();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
                    }}>Excluir</button>}
                </div>
            </>}
        </>}
        {mode!=='detail' && <button type="button" className="secondary" onClick={()=>setMode('detail')}>Voltar</button>}
        <Panel title="Histórico da conta"><Table rows={events.data} columns={[dateCol('at','Data'),{key:'kind',label:'Ação',render:r=>({SETTLE:'Quitação',REVERSE:'Estorno',CANCEL:'Cancelamento'} as Record<string,string>)[r.kind]||r.kind},cashCol('amount','Valor'),{key:'method',label:'Forma',render:r=>r.method?methodName(r.method):'—'},col('reason','Motivo'),col('actor','Operador')]}/></Panel>
    </Modal>;
}
export function FinancialAccounts({direction, onChange}: {direction:'PAY'|'RECEIVE';onChange:()=>Promise<unknown>}) {
    const accounts=useData<Row[]>(`/api/admin/accounts?direction=${direction}`,[]);
    const [account,setAccount]=useState<Row|null>(null);
    const [formKey,setFormKey]=useState(0);
    const [filter,setFilter]=useState('Todas');
    async function refresh(){await accounts.refresh();await onChange();}
    return <Panel title={direction==='PAY'?'Contas a pagar':'Contas a receber'}>
        <ErrorText error={accounts.error}/>
        <Form key={formKey} button="Cadastrar conta" submit={async d=>{await api('/api/admin/accounts','POST',{direction,...accountBody(d)});setFormKey(k=>k+1);await refresh();}}><AccountFields/></Form>
        <Field label="Filtrar situação"><select value={filter} onChange={e=>setFilter(e.target.value)}>{['Todas','Em aberto','Vencida','Quitada','Cancelada'].map(s=><option key={s}>{s}</option>)}</select></Field>
        <Table rows={accounts.data.filter(a=>filter==='Todas'||state(a)===filter)} columns={[col('description','Descrição'),cashCol('amount','Valor'),dateCol('due','Vencimento'),{key:'state',label:'Situação',render:r=><span className={'status '+(r.cancelled_at?'red':r.paid_at?'green':r.due<today()?'red':'amber')}>{state(r)}</span>}]} onSelect={setAccount}/>
        {account && <AccountDetail key={account.id} account={account} close={()=>setAccount(null)} refresh={refresh}/>}
    </Panel>;
}
