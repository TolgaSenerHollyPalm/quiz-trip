import { useState } from 'react'
import { useAppData } from '../app/appData.ts'
import { href, navigate } from '../app/router.ts'
import type { TripState } from '../game/types.ts'
import { applySuggestions } from '../trips/checklist.ts'
import { findCountry, onlyCity } from '../trips/destinations.ts'
import { applyPlaceLists } from '../trips/placeSuggestions.ts'
import { TRANSPORTS, TRIP_KINDS, type Transport, type TripKind } from '../trips/types.ts'
import { Button } from 'kitshelf-ui/ui/Button.tsx'
import ChoiceGroup from 'kitshelf-ui/ui/ChoiceGroup.tsx'
import { TRANSPORT_LABELS, TRIP_KIND_LABELS } from '../ui/labels.ts'
import Missing from 'kitshelf-ui/ui/Missing.tsx'
import RequiredMark from 'kitshelf-ui/ui/RequiredMark.tsx'
import Screen from 'kitshelf-ui/ui/Screen.tsx'
import { tripTheme } from '../ui/tripTheme.ts'
import text from 'kitshelf-ui/ui/text.module.css'
import TransportIcon from '../ui/TransportIcon.tsx'
import TripKindIcon from '../ui/TripKindIcon.tsx'
import styles from './TripFormScreen.module.css'

/** Editing a trip that already exists; creating one is the wizard's job. */
export default function TripFormScreen({ tripId }: { tripId: string }) {
  const { destinations, trips, saveTrip } = useAppData()
  const existing = trips.find((trip) => trip.id === tripId)
  const [name, setName] = useState(existing?.name ?? '')
  const [startDate, setStartDate] = useState(existing?.startDate ?? '')
  const [endDate, setEndDate] = useState(existing?.endDate ?? '')
  const [transport, setTransport] = useState<Transport | undefined>(existing?.transport)
  const [kind, setKind] = useState<TripKind | undefined>(existing?.kind)
  const [country, setCountry] = useState(existing?.country ?? '')
  const [cityId, setCityId] = useState(existing?.cityId ?? '')
  const [problems, setProblems] = useState<string[]>([])

  if (!existing) return <Missing message="Bu seyahat bulunamadı." back={href({ screen: 'home' })} />

  const save = () => {
    const found: string[] = []
    if (name.trim() === '') found.push('Seyahate bir ad ver.')
    if (country === '') found.push('Seyahatin ülkesini seç.')
    if (startDate === '') found.push('Gidiş tarihini seç.')
    if (endDate !== '' && startDate !== '' && endDate < startDate) found.push('Dönüş, gidişten önce olamaz.')
    setProblems(found)
    if (found.length > 0) return

    const trip: TripState = {
      ...existing,
      name: name.trim(),
      startDate,
      endDate: endDate === '' ? undefined : endDate,
      transport,
      kind,
      country,
      cityId: cityId === '' ? undefined : cityId,
    }
    // The suggestions follow the vehicle and the holiday type, so they are refreshed when those change.
    const stale = existing.transport !== transport || existing.kind !== kind || existing.checklist.length === 0
    // Likewise what to buy and taste follows the place.
    const moved = existing.country !== trip.country || existing.cityId !== trip.cityId
    saveTrip({
      ...trip,
      ...(stale && { checklist: applySuggestions(trip) }),
      ...(moved && applyPlaceLists(trip, destinations)),
    })
    navigate({ screen: 'trip', tripId: trip.id }, { replace: true })
  }

  return (
    <Screen
      title="Seyahati düzenle"
      back={href({ screen: 'trip', tripId })}
      theme={tripTheme(existing.kind)}
      footer={
        <Button variant="primary" big onClick={save}>
          Kaydet
        </Button>
      }
    >
      <label className={styles.field}>
        <span className={styles.label}>
          Seyahatin adı
          <RequiredMark />
        </span>
        <input
          className={styles.input}
          value={name}
          maxLength={60}
          placeholder="Ör. Sharm tatili"
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <div className={styles.pair}>
        <label className={styles.field}>
          <span className={styles.label}>
            Gidiş
            <RequiredMark />
          </span>
          <input
            className={styles.input}
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Dönüş</span>
          <input
            className={styles.input}
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </label>
      </div>

      <p className={text.hint}>Dönüş tarihini girersen sayaç seyahat boyunca devam eder.</p>

      <ChoiceGroup
        label="Nasıl gidiyorsun?"
        options={TRANSPORTS.map((value) => ({
          value,
          label: TRANSPORT_LABELS[value],
          icon: <TransportIcon transport={value} size={22} decorative />,
        }))}
        selected={transport ? [transport] : []}
        onToggle={(value) => setTransport(value === transport ? undefined : value)}
      />
      <ChoiceGroup
        label="Ne tatili?"
        options={TRIP_KINDS.map((value) => ({ value, label: TRIP_KIND_LABELS[value], icon: <TripKindIcon kind={value} size={22} /> }))}
        selected={kind ? [kind] : []}
        onToggle={(value) => setKind(value === kind ? undefined : value)}
      />

      <ChoiceGroup
        label="Ülke"
        required
        options={destinations.map((option) => ({ value: option.code, label: option.name }))}
        selected={country === '' ? [] : [country]}
        pickOne
        placeholder="Ülke seç…"
        onToggle={(code) => {
          setCountry(code)
          setCityId(onlyCity(destinations, code)?.id ?? '')
        }}
      />
      <ChoiceGroup
        label="Şehir"
        options={[
          ...(onlyCity(destinations, country) ? [] : [{ value: '', label: 'Farketmez' }]),
          ...(findCountry(destinations, country)?.cities ?? []).map((city) => ({ value: city.id, label: city.name })),
        ]}
        selected={[cityId]}
        onToggle={setCityId}
        pickOne
      />
      <p className={text.hint}>
        Destinasyon, seyahate hangi soru paketlerinin uyduğunu belirler; paketleri seyahatin kendi “Soru paketleri”
        ekranından yönetirsin. Araç ve tatil türünü değiştirdiğinde hazırlık listesi yenilenir.
      </p>

      {problems.length > 0 && (
        <ul className={styles.problems} role="alert">
          {problems.map((problem) => (
            <li key={problem} className={text.problem}>
              {problem}
            </li>
          ))}
        </ul>
      )}

    </Screen>
  )
}
