import { useState } from 'react';
import { api, cents, money, key, type Row } from './api';
import { Heading, Panel, Table, col, cashCol, dateCol, Field, Form, Modal, useData, str, nullable, optNum, ErrorText } from './ui';
import { ProductAutocomplete } from './ProductAutocomplete';

const purchaseTotal = { key: 'total', label: 'Total', render: (r: Row) => r.total == null ? `Parcial: ${money(r.known_total)} (há custos ausentes)` : money(r.total) };
const purchaseColumns = [col('id','Compra'),dateCol('at','Data'),col('supplier','Fornecedor'),purchaseTotal,col('note','Observação')];

function SupplierForm({ supplier, done }: { supplier?: Row; done: () => Promise<void> }) {
    return <Form button={supplier ? 'Salvar alterações' : 'Cadastrar fornecedor'} submit={async d => {
        const body = { name: str(d,'name'), phone: nullable(d,'phone'), email: nullable(d,'email'), address: nullable(d,'address'), description: nullable(d,'description'), product_types: nullable(d,'product_types'), contact: nullable(d,'contact'), document: nullable(d,'document') };
        await api(supplier ? `/api/admin/suppliers/${supplier.id}` : '/api/admin/suppliers', supplier ? 'PUT' : 'POST', body);
        await done();
    }}>
        <div className="fields">
            <Field label="Nome"><input name="name" required maxLength={500} defaultValue={supplier?.name ?? ''}/></Field>
            <Field label="Telefone / WhatsApp"><input name="phone" type="tel" defaultValue={supplier?.phone ?? ''}/></Field>
            <Field label="E-mail"><input name="email" type="email" defaultValue={supplier?.email ?? ''}/></Field>
            <Field label="Endereço / localização"><input name="address" defaultValue={supplier?.address ?? ''}/></Field>
            <Field label="Tipos de produtos"><input name="product_types" defaultValue={supplier?.product_types ?? ''} placeholder="Ex.: Utilidades, decoração"/></Field>
            <Field label="Documento (opcional)"><input name="document" defaultValue={supplier?.document ?? ''}/></Field>
            <Field label="Contato adicional / antigo"><input name="contact" defaultValue={supplier?.contact ?? ''}/></Field>
            <Field label="Descrição"><textarea name="description" defaultValue={supplier?.description ?? ''}/></Field>
        </div>
    </Form>;
}

function SupplierDetail({ id, close, refresh }: { id: number; close: () => void; refresh: () => Promise<unknown> }) {
    const detail = useData<Row>(`/api/admin/suppliers/${id}`, {});
    const [editing,setEditing] = useState(false);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState('');
    const [linkKey,setLinkKey] = useState(0);
    const s = detail.data.supplier;
    return <Modal title={s?.name ?? 'Fornecedor'} close={close}>
        <ErrorText error={error || detail.error}/>
        {s && <>
            {editing ? <SupplierForm supplier={s} done={async () => { await detail.refresh(); await refresh(); setEditing(false); }}/> : <>
                <div className="fields">
                    <p>Telefone / WhatsApp: {s.phone || 'Não informado'}</p>
                    <p>E-mail: {s.email || 'Não informado'}</p>
                    <p>Endereço: {s.address || 'Não informado'}</p>
                    <p>Tipos de produtos: {s.product_types || 'Não informado'}</p>
                    <p>Documento: {s.document || 'Não informado'}</p>
                    <p>Contato adicional: {s.contact || 'Não informado'}</p>
                    <p>Descrição: {s.description || 'Não informado'}</p>
                </div>
                <button type="button" onClick={() => setEditing(true)}>Editar fornecedor</button>
            </>}
            <Panel title="Produtos vinculados">
                <Form key={linkKey} button="Vincular produto" submit={async d => {
                    const product_id = Number(str(d,'product_id'));
                    if (!Number.isSafeInteger(product_id) || product_id <= 0) throw Error('Selecione um produto da lista.');
                    await api(`/api/admin/suppliers/${id}/products`,'POST',{product_id});
                    await detail.refresh(); setLinkKey(k => k+1);
                }}><ProductAutocomplete includeKits={false}/></Form>
                <Table rows={detail.data.products || []} columns={[col('name','Produto'),col('reference','Referência'),{key:'active',label:'Situação',render:r=>r.active?'Ativo':'Arquivado'},{key:'unlink',label:'Vínculo',render:r=><button type="button" className="secondary" disabled={busy} onClick={async()=>{
                    if (!window.confirm(`Remover o vínculo com ${r.name}? O histórico de compras será mantido.`)) return;
                    setBusy(true);setError('');
                    try { await api(`/api/admin/suppliers/${id}/products/${r.id}`,'DELETE');await detail.refresh(); }
                    catch(e){setError((e as Error).message);}finally{setBusy(false);}
                }}>Desvincular</button>}]}/>
                <p>Um produto pode ter vários fornecedores. Uma compra com fornecedor informado cria o vínculo automaticamente.</p>
            </Panel>
            <Panel title="Histórico de compras"><Table rows={detail.data.purchases || []} columns={[col('id','Compra'),dateCol('at','Data'),purchaseTotal,col('note','Observação')]}/></Panel>
        </>}
    </Modal>;
}

export function Purchases() {
    const purchases=useData<Row[]>('/api/purchases',[]);
    const suppliers=useData<Row[]>('/api/suppliers',[]);
    const [tab,setTab]=useState('Compras');
    const [modal,setModal]=useState(false);
    const [detail,setDetail]=useState<Row|null>(null);
    const [supplierId,setSupplierId]=useState<number|null>(null);
    const [items,setItems]=useState<string[]>([]);
    const [error,setError]=useState('');
    const [supplierFormKey,setSupplierFormKey]=useState(0);
    return <>
        <Heading title="Compras e fornecedores" subtitle="Registre mercadorias recebidas e gerencie seus fornecedores." actions={<button onClick={()=>{setItems([key()]);setModal(true);}}>+ Nova compra</button>}/>
        <div className="tabs">{['Compras','Fornecedores'].map(t=><button key={t} className={tab===t?'active':'secondary'} onClick={()=>setTab(t)}>{t}</button>)}</div>
        <ErrorText error={error || purchases.error || suppliers.error}/>
        {tab==='Compras'?<Panel><Table rows={purchases.data} columns={purchaseColumns} onSelect={async r=>{try{setDetail(await api(`/api/purchases/${r.id}`));}catch(e){setError((e as Error).message);}}}/></Panel>:<Panel title="Fornecedores">
            <SupplierForm key={supplierFormKey} done={async()=>{await suppliers.refresh();setSupplierFormKey(k=>k+1);}}/>
            <Table rows={suppliers.data} columns={[col('id','Nº'),col('name','Nome'),{key:'phone',label:'Telefone / WhatsApp',render:r=>r.phone||r.contact||'—'},col('email','E-mail'),col('product_types','Tipos de produtos')]} onSelect={r=>setSupplierId(r.id)}/>
        </Panel>}
        {supplierId!==null && <SupplierDetail key={supplierId} id={supplierId} close={()=>setSupplierId(null)} refresh={suppliers.refresh}/>}
        {modal && <Modal title="Registrar compra recebida" close={()=>setModal(false)}>
            <Form submit={async d=>{
                if (!items.length) throw Error('Informe pelo menos um item.');
                const body=items.map(k=>{
                    const product_id=Number(str(d,`product_${k}`));
                    const qty=Number(str(d,`qty_${k}`));
                    const raw=str(d,`cost_${k}`).trim();
                    if(!Number.isSafeInteger(product_id)||product_id<=0||!Number.isSafeInteger(qty)||qty<=0)throw Error('Selecione o produto e informe uma quantidade inteira positiva.');
                    return {product_id,qty,cost:raw===''?null:cents(raw)};
                });
                await api('/api/admin/purchases','POST',{supplier_id:optNum(d,'supplier'),note:nullable(d,'note'),items:body});
                setModal(false);await purchases.refresh();await suppliers.refresh();
            }}>
                <Field label="Fornecedor"><select name="supplier"><option value="">Não informado</option>{suppliers.data.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                {items.map(k=><div className="fields" key={k}>
                    <ProductAutocomplete name={`product_${k}`} includeKits={false}/>
                    <Field label="Quantidade"><input name={`qty_${k}`} type="number" min="1" step="1" required defaultValue="1"/></Field>
                    <Field label="Custo unitário (R$) — opcional"><input name={`cost_${k}`} type="number" min="0" step="0.01" placeholder="Não informado"/></Field>
                    <button type="button" className="secondary" disabled={items.length===1} onClick={()=>setItems(a=>a.filter(x=>x!==k))}>Remover</button>
                </div>)}
                <button type="button" className="secondary" onClick={()=>setItems(a=>[...a,key()])}>+ Item</button>
                <Field label="Observação"><input name="note"/></Field>
                <p className="notice">Custo em branco significa desconhecido, não zero. Se houver custo desconhecido no estoque, o custo médio ficará não informado até revisão no cadastro do produto ou reposição com estoque zerado. A compra não cria despesa nem conta a pagar automaticamente.</p>
            </Form>
        </Modal>}
        {detail && <Modal title={`Compra #${detail.purchase.id}`} close={()=>setDetail(null)}>
            <p>{detail.purchase.total==null?`Total ainda desconhecido. Subtotal informado: ${money(detail.purchase.known_total)}`:`Total: ${money(detail.purchase.total)}`}</p>
            <Table rows={detail.items} columns={[col('name','Produto'),col('qty','Qtd.'),cashCol('cost','Custo unitário')]}/>
        </Modal>}
    </>;
}
