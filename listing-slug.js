// Gives every card on the Explore page its own web address, based on its name.
// explore.html uses this to link to a listing, and listing.html uses it to find that card again.
function cchListings(doc) {
    const cards = [...doc.querySelectorAll('.project-card')];
    const used = {};
    const listings = [];
    // Count from the bottom (oldest) up, so adding a new card never changes an existing link
    for (let i = cards.length - 1; i >= 0; i--) {
        const title = cards[i].querySelector('h3');
        if (!title) continue;
        const base = title.textContent.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'listing';
        used[base] = (used[base] || 0) + 1;
        listings.unshift({ card: cards[i], slug: used[base] > 1 ? `${base}-${used[base]}` : base });
    }
    return listings;
}
