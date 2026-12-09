import type {
  PaymentTransactionStatus,
  PaymentUIState,
} from '../../types';
import { isPaymentCancellable } from '../../utils/commerce';
import type { PaymentRecord } from './types';

function readStorage(): PaymentRecord[] {
  return [];
}

function writeStorage(_records: PaymentRecord[]): void {}

export class PaymentRepository {
  findByOrderId(orderId: string): PaymentRecord | undefined {
    return readStorage().find((rec) => rec.orderId === orderId);
  }

  findByIdempotencyKey(key: string): PaymentRecord | undefined {
    return readStorage().find((rec) => rec.idempotencyKey === key);
  }

  findByExternalReference(externalReference: string): PaymentRecord | undefined {
    return readStorage().find((rec) => rec.externalReference === externalReference);
  }

  save(record: PaymentRecord): PaymentRecord {
    const all = readStorage();
    const existingIdx = all.findIndex((r) => r.orderId === record.orderId);
    if (existingIdx >= 0) {
      all[existingIdx] = record;
    } else {
      all.unshift(record);
    }
    writeStorage(all);
    return record;
  }

  transitionStatus(
    orderId: string,
    nextStatus: PaymentTransactionStatus,
    nextUiState: PaymentUIState,
    message: string,
    updates?: Partial<
      Pick<
        PaymentRecord,
        'externalReference' | 'paymentReference' | 'paymentUrl' | 'qrPayload' | 'qrImageUrl' | 'expiresAt'
      >
    >
  ): PaymentRecord | undefined {
    const current = this.findByOrderId(orderId);
    if (!current) return undefined;

    // Protect against duplicate confirmation or modifying already-paid operations
    if (current.status === 'paid') {
      if (nextStatus === 'paid') {
        return current;
      }
      throw new Error('No es posible modificar o cancelar un pago ya confirmado.');
    }

    if (nextStatus === 'cancelled' && !isPaymentCancellable(current.status)) {
      throw new Error('La operación ya no puede cancelarse en su estado actual.');
    }

    const timestamp = new Date().toISOString();
    const updated: PaymentRecord = {
      ...current,
      ...updates,
      status: nextStatus,
      uiState: nextUiState,
      statusMessage: message,
      updatedAt: timestamp,
      statusHistory: [
        ...(current.statusHistory ?? []),
        {
          timestamp,
          status: nextStatus,
          uiState: nextUiState,
          reason: message,
        },
      ],
    };
    return this.save(updated);
  }
}

export const defaultPaymentRepository = new PaymentRepository();
