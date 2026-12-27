/** What changes from one country to another. */
export interface Country {
    name: string;
    currency: string;
    miles: boolean;
    words: string
}
const c = (name: string, currency: string, miles: boolean, words: string): Country => ({
    name,
    currency,
    miles,
    words,
})
export const COUNTRIES: Record<string, Country> = {
    CA: c('Canada', 'CAD', false, 'used price'),
    US: c('United States', 'USD', true, 'used price'),
    GB: c('United Kingdom', 'GBP', true, 'used price'),
    IE: c('Ireland', 'EUR', false, 'used price'),
    AU: c('Australia', 'AUD', false, 'used price'),
    NZ: c('New Zealand', 'NZD', false, 'used price'),
    FR: c('France', 'EUR', false, 'prix occasion'),
    BE: c('Belgium', 'EUR', false, 'prix occasion'),
    CH: c('Switzerland', 'CHF', false, 'prix occasion'),
    DE: c('Germany', 'EUR', false, 'gebraucht preis'),
    ES: c('Spain', 'EUR', false, 'precio segunda mano'),
    IT: c('Italy', 'EUR', false, 'prezzo usato'),
    NL: c('Netherlands', 'EUR', false, 'tweedehands prijs'),
}
export const CURRENCIES = ['CAD', 'USD', 'EUR', 'GBP', 'AUD', 'NZD', 'CHF']
export const EUROPE = new Set(['IE', 'FR', 'BE', 'CH', 'DE', 'ES', 'IT', 'NL'])

const LOCAL: Record<string, string[]> = {
    CA: ['kijiji.ca', 'ebay.ca'],
    US: ['craigslist.org', 'ebay.com'],
    GB: ['gumtree.com', 'ebay.co.uk'],
    IE: ['adverts.ie', 'donedeal.ie'],
    AU: ['gumtree.com.au', 'ebay.com.au'],
    NZ: ['trademe.co.nz'],
    FR: ['leboncoin.fr', 'ebay.fr'],
    BE: ['2ememain.be', '2dehands.be'],
    CH: ['ricardo.ch', 'tutti.ch'],
    DE: ['kleinanzeigen.de', 'ebay.de'],
    ES: ['wallapop.com', 'ebay.es'],
    IT: ['subito.it', 'ebay.it'],
    NL: ['marktplaats.nl'],
}
const CARS: Record<string, string[]> = {
    CA: ['autotrader.ca', 'cargurus.ca', 'kijiji.ca'],
    US: ['cargurus.com', 'autotrader.com', 'kbb.com'],
    GB: ['autotrader.co.uk'],
    AU: ['carsales.com.au'],
    FR: ['lacentrale.fr', 'leboncoin.fr'],
    DE: ['mobile.de', 'autoscout24.de'],
    NZ: ['trademe.co.nz'],
    IE: ['donedeal.ie'],
}
const COLLECTIBLES: Record<string, string[]> = {
    lego: ['brickeconomy.com', 'bricklink.com'],
    'trading cards': ['pricecharting.com'],
}

export function sites(country: string, category: string): string[] {
    if (category === 'car') return CARS[country] ?? LOCAL[country]
    return [...(COLLECTIBLES[category] ?? []), ...LOCAL[country]]
}
