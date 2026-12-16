/** Clés Redis du module social. Toutes préfixées pour ne jamais croiser celles de la base. */
export const S = {
  reactions: (gid: string) => `group:${gid}:social:reactions`, // hash eventId → { emoji: userId[] }
  comments: (gid: string) => `group:${gid}:social:comments`, // hash eventId → FeedComment[]
  listings: (gid: string) => `group:${gid}:social:listings`, // hash listingId → Listing
  parties: (gid: string) => `group:${gid}:social:parties`, // zset partyId (score = startsAt)
  editions: (gid: string) => `group:${gid}:social:editions`, // hash cardId → CardEdition
  pending: (gid: string) => `group:${gid}:social:pending`, // hash cardId → { subjectUserId, at }
  partyPoints: (gid: string) => `group:${gid}:social:partypoints`, // zset userId → points cumulés
  showcase: (gid: string) => `group:${gid}:social:showcase`, // hash userId → cardId[] (vitrine épinglée)
  party: (pid: string) => `social:party:${pid}`,
  partyCode: (code: string) => `social:partycode:${code.toUpperCase()}`,
  attendees: (pid: string) => `social:party:${pid}:attendees`, // set userId
  partyFilms: (pid: string) => `social:party:${pid}:films`, // set userId ayant reçu le bonus
  privacy: (uid: string) => `social:privacy:${uid}`,
  claim: (token: string) => `social:claim:${token}`,
  cardClaim: (cid: string) => `social:card:${cid}:claim`,
  lock: (name: string) => `social:lock:${name}`,
};
