import { randomUUID } from 'node:crypto';
import type { Coordinates, DriveContext, Place, PlanOption } from '@wayfinder/shared';
import { CONVERSATION_TTL_MS, MAX_CONVERSATIONS } from '../config/constants.js';
import type { TripProposal } from './tools.js';

/** The latest options. Only these can be confirmed, so an outdated plan is never saved. */
type Offer = { options: PlanOption[]; arriveBy: Date | null };

/**
 * What the app remembers between messages. It stays in memory only, because it holds the
 * user's words and location, and map data that providers do not allow us to store.
 */
export class Conversation {
  readonly id = randomUUID();
  readonly createdAt = Date.now();
  readonly turns: { driver: string; app: string }[] = [];
  trip: TripProposal | null = null;
  offer: Offer | null = null;
  /** Every plan that was shown, as the trip it would become. */
  readonly settledTrips = new Map<string, TripProposal>();
  /** Set while the trip is being driven. */
  drive: (DriveContext & { visitedLabels: string[] }) | null = null;

  private readonly places = new Map<string, Place>();
  private readonly refs = new Map<string, string>();

  constructor(
    readonly userId: string,
    public start: Coordinates,
  ) {}

  /** The model only ever handles these short refs. Places get in here from lookups alone. */
  remember(place: Place): string {
    const ref = this.refs.get(place.placeId) ?? `p${this.refs.size + 1}`;
    this.refs.set(place.placeId, ref);
    this.places.set(ref, place);
    return ref;
  }

  find(ref: string): Place | undefined {
    return this.places.get(ref);
  }

  findRef(placeId: string): string | undefined {
    return this.refs.get(placeId);
  }

  knownPlaces(): [ref: string, place: Place][] {
    return [...this.places];
  }
}

export class ConversationStore {
  private readonly conversations = new Map<string, Conversation>();

  create(userId: string, start: Coordinates): Conversation {
    this.removeOld();
    const conversation = new Conversation(userId, start);
    this.conversations.set(conversation.id, conversation);
    return conversation;
  }

  /** Scoped to the user, so a leaked ID is useless to anyone else. */
  find(userId: string, id: string): Conversation | undefined {
    this.removeOld();
    const conversation = this.conversations.get(id);
    return conversation?.userId === userId ? conversation : undefined;
  }

  private removeOld() {
    // A Map keeps the order things were added in, so the oldest come first.
    for (const [id, { createdAt }] of this.conversations) {
      const isExpired = Date.now() - createdAt > CONVERSATION_TTL_MS;
      if (!isExpired && this.conversations.size < MAX_CONVERSATIONS) return;
      this.conversations.delete(id);
    }
  }
}
