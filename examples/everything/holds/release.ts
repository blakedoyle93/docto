// Example file for examples/everything.md: what happens to seats when an order is refunded.
import { inventory } from "./inventory";

export interface RefundedOrder { orderId: string; eventId: string; seatIds: string[] }

/** Called once a refund has settled. */
export async function releaseSeats(order: RefundedOrder): Promise<void> {
  // Seats go straight back on public sale. Nobody is told:
  // there is no list of people who asked for a ticket after sell-out.
  await inventory.markAvailable(order.eventId, order.seatIds);
}
