// Greške iz funkcija u bazi (DK0xx i standardni kodovi) → poruke na srpskom.

const MESSAGES: Record<string, string> = {
  DK001: 'Izabrani tip usluge je sakriven ili više ne postoji. Izaberi drugi.',
  DK010: 'Status može da se menja samo za odvoze tog dana. Osveži stranicu.',
  DK011: 'Taj status ne može da se izabere.',
  DK012: 'Ovaj odvoz je spojen sa drugim odvozom istog klijenta. Osveži stranicu.',
  DK013: 'Klijent je arhiviran, pa status njegovog odvoza ne može da se menja.',
  DK014: 'Za preskočen odvoz izaberi razlog, a za „Drugo“ upiši napomenu.',
  DK015: 'Izmena je napravljena pre više od 2 dana, pa nije primenjena.',
  DK016: 'Ovaj odvoz je u međuvremenu promenjen na drugom mestu. Ostala je novija izmena.',
  DK020: 'Datum mora biti od danas do godinu dana unapred.',
  DK021: 'Klijent je arhiviran ili više ne postoji.',
  DK022: 'Za taj dan već postoji isti odvoz na čekanju.',
  DK023: 'Ovaj odvoz više ne može da se otkaže.',
  DK024: 'Ova usluga više ne može da se pomeri. Osveži stranicu.',
  DK030: 'Termin može da se otkaže od sutra do godinu dana unapred.',
  DK031: 'Tog dana nema termina po rasporedu. Osveži stranicu.',
  DK032: 'Taj termin je već otkazan.',
  DK033: 'Ovaj termin ne može da se vrati. Osveži stranicu.',
  DK040: 'Klijent već ima odsustvo u tom periodu.',
  DK041: 'Odsustvo počinje od danas, a traje najviše godinu dana.',
  DK042: 'Ovo odsustvo je već završeno.',
  P0002: 'Odvoz više ne postoji. Osveži stranicu.',
  '42501': 'Nemaš pravo na ovu promenu. Prijavi se ponovo.',
}

export function pickupErrorMessage(code: string | undefined, fallback = 'Promena nije uspela. Pokušaj ponovo.'): string {
  return (code && MESSAGES[code]) || fallback
}
