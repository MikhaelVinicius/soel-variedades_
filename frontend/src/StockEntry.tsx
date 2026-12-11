
import { useState, useRef, type FormEvent } from 'react';
import { api, type Row } from './api';
import { Modal, Field, ErrorText } from './ui';

type StockEntryProps = {
    product: Row;
    close: () => void;
    done: () => void;
};

export function StockEntry({
    product,
    close,
    done
}: StockEntryProps) {

    const [qty, setQty] = useState('');
    const [observation, setObservation] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const processing = useRef(false);

    const currentStock = Number(product.stock);
    const quantity = Number(qty);

    const valid =
        qty.trim() !== '' &&
        Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        quantity <= 1000000000;

    const estimatedStock = currentStock + (
        valid ? quantity : 0
    );

    async function submit(e: FormEvent<HTMLFormElement>) {

        e.preventDefault();

        if (processing.current) return;

        setError('');

        if (!valid) {
            setError(
                'Informe uma quantidade inteira maior que zero.'
            );
            return;
        }

        processing.current = true;
        setBusy(true);

        try {

            const reason = observation.trim()
                ? `Reposição de mercadoria — ${observation.trim()}`
                : 'Reposição de mercadoria';

            await api(
                '/api/admin/stock',
                'POST',
                {
                    product_id: Number(product.id),
                    kind: 'IN',
                    qty: quantity,
                    reason
                }
            );

            done();

        } catch (e) {

            setError((e as Error).message);

        } finally {

            processing.current = false;
            setBusy(false);

        }
    }

    return (
        <Modal
            title="Entrada de estoque"
            close={() => {
                if (!processing.current) close();
            }}
        >

            <h2>{product.name}</h2>

            <p>
                Registre a quantidade de mercadorias
                recebidas para este produto.
            </p>

            <div className="fields">

                <div>
                    <p>Estoque atual</p>
                    <h2>{currentStock} unidades</h2>
                </div>

                <div>
                    <p>Estoque previsto após entrada</p>

                    <h2 style={{ color: '#168847' }}>
                        {estimatedStock} unidades
                    </h2>
                </div>

            </div>

            <form
                className="form"
                onSubmit={submit}
            >

                <Field label="Quantidade recebida *">

                    <input
                        type="number"
                        min="1"
                        max="1000000000"
                        step="1"
                        required
                        autoFocus
                        disabled={busy}
                        placeholder="Ex.: 20"
                        value={qty}
                        onChange={e => setQty(e.target.value)}
                    />

                </Field>

                <Field label="Observação (opcional)">

                    <textarea
                        maxLength={450}
                        disabled={busy}
                        placeholder="Ex.: Mercadoria recebida do fornecedor"
                        value={observation}
                        onChange={e =>
                            setObservation(e.target.value)
                        }
                    />

                </Field>

                <p className="notice">
                    A entrada será registrada como reposição
                    de mercadoria no histórico de movimentações.
                </p>

                <ErrorText error={error}/>

                <div className="actions">

                    <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={close}
                    >
                        Cancelar
                    </button>

                    <button
                        type="submit"
                        disabled={busy || !valid}
                        style={{
                            background: '#168847',
                            color: '#ffffff'
                        }}
                    >
                        {busy
                            ? 'Registrando...'
                            : 'Confirmar entrada'}
                    </button>

                </div>

            </form>

        </Modal>
    );
}
