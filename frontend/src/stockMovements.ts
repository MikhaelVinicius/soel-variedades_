import type { Row } from './api';

export type MovementOperation = 'IN' | 'OUT' | 'COUNT';

export const movementReasons: Record<MovementOperation, readonly string[]> = {
    IN: ['Reposição de mercadoria', 'Devolução', 'Ajuste', 'Outros'],
    OUT: ['Ajuste', 'Avaria', 'Perda/extravio', 'Uso interno', 'Descarte', 'Outros'],
    COUNT: ['Ajuste de inventário', 'Correção de saldo', 'Outros']
};

export function movementReason(operation: MovementOperation, reason: string, observation: string) {
    if (!movementReasons[operation].includes(reason)) {
        throw new Error('Selecione um motivo válido.');
    }
    const note = observation.trim();
    if (note.length > 450) {
        throw new Error('A observação deve ter até 450 caracteres.');
    }
    return note ? `${reason} — ${note}` : reason;
}

export function movementKind(operation: MovementOperation, reason: string) {
    if (operation !== 'OUT') return operation;
    switch (reason) {
        case 'Avaria': return 'DAMAGE';
        case 'Perda/extravio': return 'LOSS';
        case 'Uso interno': return 'PERSONAL';
        default: return 'OUT';
    }
}

export function movementLabel(row: Row): string {
    const reason = String(row.reason ?? '').split(' — ')[0].trim().toLocaleLowerCase('pt-BR');
    switch (row.kind) {
        case 'INITIAL': return 'Estoque inicial';
        case 'PURCHASE': return 'Compra';
        case 'SALE':
        case 'SALE_KIT': return 'Venda';
        case 'RETURN': return 'Devolução';
        case 'IN': return 'Entrada';
        case 'OUT':
            if (reason === 'descarte') return 'Descarte';
            if (reason === 'avaria') return 'Avaria';
            if (reason === 'perda' || reason === 'perda/extravio') return 'Perda';
            if (reason === 'uso interno' || reason === 'uso pessoal') return 'Uso interno';
            return 'Saída';
        case 'LOSS': return 'Perda';
        case 'DAMAGE': return 'Avaria';
        case 'PERSONAL': return 'Uso interno';
        case 'COUNT': return 'Ajuste';
        default: return `Outro (${String(row.kind ?? 'não informado')})`;
    }
}
