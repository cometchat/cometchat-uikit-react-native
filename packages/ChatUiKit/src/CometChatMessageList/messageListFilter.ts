// ENG-58774: the message list loads with one filter (its own types/categories, or those of an
// integrator's builder). Every read and every live message must pass the same filter, or a message
// the list never loads (a hidden group-member notice) leaks in as a blank row, bumps the unread
// badge and keeps the chat from being marked read. These helpers hold that rule in one place.

/** The types and categories the list loads. `null` for a dimension = not restricted. */
export interface MessageListFilter {
  types: string[] | null;
  categories: string[] | null;
}

const ACTION_CATEGORY = "action";
const STREAM_CATEGORY = "stream_message"; // MessageCategoryConstants.stream

/** Whether `message` is one the list would load: its type and category pass the filter. */
export function isAcceptedByFilter(filter: MessageListFilter | null, message: any): boolean {
  if (!filter) return true;
  if (filter.types && !filter.types.includes(message?.getType?.())) return false;
  if (filter.categories && !filter.categories.includes(message?.getCategory?.())) return false;
  return true;
}

/** Puts the list's filter on a request builder. A dimension the filter leaves open stays as the builder has it. */
export function applyFilterToRequest<B extends { setTypes(t: string[]): any; setCategories(c: string[]): any }>(
  builder: B,
  filter: MessageListFilter | null
): B {
  if (filter?.types) builder.setTypes(filter.types);
  if (filter?.categories) builder.setCategories(filter.categories);
  return builder;
}

/**
 * The filter the list's extra reads (newer page, around a message, first unread) use. With an
 * integrator's builder it is that builder's filter: a dimension it leaves open stays open, as in the
 * main read; a builder that sets neither takes the kit's defaults, as these reads always had (without
 * them a jump returns the hidden edit/delete records). Without one, the kit's defaults fill what the
 * list's filter leaves open.
 */
export function readFilterFor(
  filter: MessageListFilter | null,
  hasCustomBuilder: boolean,
  defaults: MessageListFilter
): MessageListFilter | null {
  if (hasCustomBuilder && (filter?.types || filter?.categories)) return filter;
  return { types: filter?.types ?? defaults.types, categories: filter?.categories ?? defaults.categories };
}

/**
 * Whether a live message stays out of the list because the filter excludes it. Passed through:
 * - a message the user composed (sent here or from another of their devices; not an action notice),
 *   so an own send always shows;
 * - a reply arriving in the main list: it is never shown there, but it still bumps its parent's
 *   reply count;
 * - a stream message (an AI agent's in-progress answer, kit-built or of the stream category),
 *   which no request returns but an agent chat shows live.
 */
export function isLiveMessageFiltered(
  filter: MessageListFilter | null,
  message: any,
  context: { loggedInUid: string | null | undefined; inThread: boolean }
): boolean {
  if (!filter || !message || message.isStreamMessage || message.getCategory?.() === STREAM_CATEGORY) return false;
  if (!context.inThread && message.getParentMessageId?.()) return false;
  const senderUid = message.getSender?.()?.getUid?.() ?? message.sender?.uid;
  const ownComposed =
    !!context.loggedInUid && senderUid === context.loggedInUid && message.getCategory?.() !== ACTION_CATEGORY;
  if (ownComposed) return false;
  return !isAcceptedByFilter(filter, message);
}
