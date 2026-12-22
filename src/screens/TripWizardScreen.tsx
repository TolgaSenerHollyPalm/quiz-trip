import { useEffect, useState } from 'react'
import { useAppData } from '../app/appData.ts'
import { href, navigate } from '../app/router.ts'
import { newTrip } from '../game/trip.ts'
import type { TripState } from '../game/types.ts'
import { bundledPacks } from '../packs/bundled.ts'
import { fetchPackList, type IndexEntry } from '../packs/sync.ts'
import { applySuggestions } from '../trips/checklist.ts'
import { destinationName, findCountry, onlyCity } from '../trips/destinations.ts'
import { defaultPacks, matchesDestination, packOfferOnCreate, shortPackTitle } from '../trips/packMatch.ts'
import { applyPlaceLists } from '../trips/placeSuggestions.ts'
import { todayIso } from '../trips/dates.ts'
import { TRANSPORTS, TRIP_KINDS, type Transport, type TripKind } from '../trips/types.ts'
import { Button } from 'kitshelf-ui/ui/Button.tsx'
import ChoiceGroup from 'kitshelf-ui/ui/ChoiceGroup.tsx'
import { CheckIcon, PlusIcon } from 'kitshelf-ui/ui/icons.tsx'
import { CloudIcon } from '../ui/icons.tsx'
import { TRANSPORT_LABELS, TRIP_KIND_LABELS } from '../ui/labels.ts'
import ProgressBar from 'kitshelf-ui/ui/ProgressBar.tsx'
import RequiredMark from 'kitshelf-ui/ui/RequiredMark.tsx'
import Screen from 'kitshelf-ui/ui/Screen.tsx'
import text from 'kitshelf-ui/ui/text.module.css'
import TransportIcon from '../ui/TransportIcon.tsx'
import TripKindIcon from '../ui/TripKindIcon.tsx'
import { useOnline } from 'kitshelf-ui/ui/useOnline.ts'
import styles from './TripWizardScreen.module.css'

const ANY_CITY = '' // "the whole country", which brings every pack of that country

/** Creating a trip one question at a time: where, when, how, and what to play with. */
export default function TripWizardScreen() {
  const { destinations, packs, saveTrip, downloadPacks, addPacks } = useAppData()
  const online = useOnline()
  const [step, setStep] = useState(0)
  const [country, setCountry] = useState<string>()
  const [cityId, setCityId] = useState<string>(ANY_CITY)
  const [startDate, setStartDate] = useState(todayIso())
  const [endDate, setEndDate] = useState('')
  const [transport, setTransport] = useState<Transport>()
  const [kind, setKind] = useState<TripKind>()
  const [typedName, setTypedName] = useState<string>() // undefined until the player renames the trip
  const [chosenPacks, setChosenPacks] = useState<string[]>([])
  const [touched, setTouched] = useState(false) // once the player taps a pack, the rule no longer chooses
  const [offered, setOffered] = useState<IndexEntry[]>()
  const [listProblem, setListProblem] = useState<string>()
  const [busy, setBusy] = useState(false)

  const destination = { country, ...(cityId !== ANY_CITY && { cityId }) }
  const suggestedName = destinationName(destinations, country, cityId === ANY_CITY ? undefined : cityId)
  const name = typedName ?? suggestedName // the destination names the trip until the player does
  const cities = findCountry(destinations, country)?.cities ?? []
  const cityIsCountry = onlyCity(destinations, country) !== undefined
  const countryName = findCountry(destinations, country)?.name
  // The country was the first answer, so a pack titled "Mısır — Sharm el-Şeyh" shows as "Sharm el-Şeyh".
  const shortTitle = (title: string) => shortPackTitle(title, countryName)
  // What the device already has, then what the app itself carries, then what the server offers.
  const installed = packs.filter((pack) => matchesDestination(pack, destination))
  const inApp = bundledPacks().filter(
    (pack) => matchesDestination(pack, destination) && !installed.some((other) => other.id === pack.id),
  )
  const atHand = [...installed, ...inApp]
  const choices = [
    ...atHand.map((pack) => ({ id: pack.id, title: pack.title, questionCount: pack.questions.length })),
    ...(offered ?? [])
      .filter((entry) => !atHand.some((pack) => pack.id === entry.id))
      .map((entry) => ({ id: entry.id, title: entry.title, questionCount: entry.questionCount })),
  ]
  // Until the player taps a pack the rule chooses, so a list that arrives late still brings its pack in.
  const pins = [...atHand, ...(offered ?? [])]
  const defaults = defaultPacks(destination, pins)
  const chosen = touched ? chosenPacks : defaults
  const place = (cityId !== ANY_CITY && cities.find((city) => city.id === cityId)?.name) || countryName || ''

  const steps = [
    { title: 'Nereye gidiyorsun?', ready: country !== undefined },
    { title: 'Hangi şehir?', ready: true },
    { title: 'Ne zaman?', ready: startDate !== '' && (endDate === '' || endDate >= startDate) },
    { title: 'Nasıl gidiyorsun?', ready: true },
    { title: 'Ne tatili?', ready: true },
    { title: 'Seyahatin adı', ready: name.trim() !== '' },
    { title: 'Soru paketleri', ready: true },
  ]
  const last = steps.length - 1

  // The list is only worth fetching once the destination is settled and the player reaches the last step.
  useEffect(() => {
    if (step !== last || offered !== undefined || !online || country === undefined) return undefined
    let active = true
    fetchPackList({
      fetch: (url, init) => fetch(url, init),
      store: { versions: () => Promise.resolve(new Map()), saveIfNewer: () => Promise.resolve(false) },
      baseUrl: import.meta.env.BASE_URL,
      wanted: (pin) => matchesDestination(pin, { country, ...(cityId !== ANY_CITY && { cityId }) }),
    })
      .then((result) => {
        if (!active) return
        if (result.ok) setOffered(result.entries)
        else setListProblem(result.reason)
      })
      .catch(() => {
        if (active) setListProblem('Paket listesi alınamadı.')
      })
    return () => {
      active = false
    }
  }, [step, last, offered, online, country, cityId])

  // A new destination brings its own packs: whatever was chosen for the old one goes.
  const changeDestination = (nextCountry: string | undefined, nextCity: string) => {
    setCountry(nextCountry)
    setCityId(nextCity)
    setOffered(undefined)
    setListProblem(undefined)
    setChosenPacks([])
    setTouched(false)
  }

  const create = async () => {
    setBusy(true)
    // Only what the phone or the app itself holds is linked now; a slow or hanging network must not keep the trip waiting.
    const fromApp = chosen.filter((id) => !packs.some((pack) => pack.id === id) && bundledPacks().some((pack) => pack.id === id))
    if (fromApp.length > 0) await downloadPacks(fromApp)
    const linked = chosen.filter((id) => fromApp.includes(id) || packs.some((pack) => pack.id === id))
    const later = chosen.filter((id) => !linked.includes(id))

    const offer = packOfferOnCreate({ defaults, chosen, listRead: offered !== undefined, country })
    const trip: TripState = {
      ...newTrip(crypto.randomUUID(), name.trim()),
      ...(country && { country }),
      ...(cityId !== ANY_CITY && { cityId }),
      packIds: linked,
      ...(offer && { packOffer: offer }),
      startDate,
      ...(endDate !== '' && { endDate }),
      ...(transport && { transport }),
      ...(kind && { kind }),
    }
    saveTrip({ ...trip, checklist: applySuggestions(trip), ...applyPlaceLists(trip, destinations) })
    if (later.length > 0) void addPacks(trip.id, later)
    setBusy(false)
    navigate({ screen: 'trip', tripId: trip.id }, { replace: true })
  }

  return (
    // The header leaves the wizard; the Geri button walks back through it.
    <Screen
      title="Yeni seyahat"
      eyebrow={`Adım ${step + 1} / ${steps.length}`}
      back={href({ screen: 'home' })}
      footer={
        <div className={styles.nav}>
          {step > 0 && (
            <Button onClick={() => setStep(step - 1)} disabled={busy}>
              Geri
            </Button>
          )}
          {step < last ? (
            <Button variant="primary" big disabled={!steps[step].ready} onClick={() => setStep(step + 1)}>
              Devam
            </Button>
          ) : (
            <Button variant="primary" big disabled={busy} onClick={() => void create()}>
              {busy ? 'Hazırlanıyor…' : 'Seyahati oluştur'}
            </Button>
          )}
        </div>
      }
    >
      <ProgressBar value={step + 1} max={steps.length} tone="teal" label="Adım" thick />
      <h2 className={styles.question}>{steps[step].title}</h2>

      {step === 0 && (
        <>
          <ChoiceGroup
            label="Ülke"
            required
            options={destinations.map((option) => ({ value: option.code, label: option.name }))}
            selected={country ? [country] : []}
            pickOne
            placeholder="Ülke seç…"
            onToggle={(code) => changeDestination(code, onlyCity(destinations, code)?.id ?? ANY_CITY)}
          />
          <p className={text.hint}>Ülke, seyahatinin soru ve eğlence paketlerini getirir. Gerisini sonra da değiştirebilirsin.</p>
        </>
      )}

      {step === 1 && (
        <>
          <ChoiceGroup
            label="Şehir"
            options={[
              ...(cityIsCountry ? [] : [{ value: ANY_CITY, label: 'Farketmez' }]),
              ...cities.map((city) => ({ value: city.id, label: city.name })),
            ]}
            selected={[cityId]}
            onToggle={(id) => changeDestination(country, id)}
            pickOne
          />
          {!cityIsCountry && (
            <p className={text.hint}>
              Şehir seçersen o şehrin paketi gelir. Seçmezsen ülkenin bütün paketleri bu seyahate eklenebilir.
            </p>
          )}
        </>
      )}

      {step === 2 && (
        <>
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
          <p className={text.hint}>Gidiş tarihiyle sayaç başlar; dönüşü girersen sayaç seyahat boyunca devam eder.</p>
          {endDate !== '' && endDate < startDate && <p className={text.problem}>Dönüş, gidişten önce olamaz.</p>}
        </>
      )}

      {step === 3 && (
        <ChoiceGroup
          label="Araç"
          options={TRANSPORTS.map((value) => ({
            value,
            label: TRANSPORT_LABELS[value],
            icon: <TransportIcon transport={value} size={22} decorative />,
          }))}
          selected={transport ? [transport] : []}
          onToggle={(value) => setTransport(value === transport ? undefined : value)}
        />
      )}

      {step === 4 && (
        <>
          <ChoiceGroup
            label="Tatil türü"
            options={TRIP_KINDS.map((value) => ({ value, label: TRIP_KIND_LABELS[value], icon: <TripKindIcon kind={value} size={22} /> }))}
            selected={kind ? [kind] : []}
            onToggle={(value) => setKind(value === kind ? undefined : value)}
          />
          <p className={text.hint}>Hazırlık listesi aracına ve tatil türüne göre hazırlanır.</p>
        </>
      )}

      {step === 5 && (
        <>
          <label className={styles.field}>
            <span className={styles.label}>
              Ad
              <RequiredMark />
            </span>
            <input
              className={styles.input}
              value={name}
              maxLength={60}
              placeholder="Ör. Sharm tatili"
              onChange={(event) => setTypedName(event.target.value)}
            />
          </label>
          <p className={text.hint}>Seyahatini listede bu adla göreceksin.</p>
        </>
      )}

      {step === last && (
        <>
          {choices.length > 0 ? (
            <>
              <fieldset className={styles.packs}>
                <legend className={styles.label}>{suggestedName} için paketler</legend>
                <ul className={styles.packList}>
                  {choices.map((choice) => {
                    const added = chosen.includes(choice.id)
                    return (
                      <li key={choice.id}>
                        <button
                          type="button"
                          className={styles.pack}
                          aria-pressed={added}
                          onClick={() => {
                            setTouched(true)
                            setChosenPacks(added ? chosen.filter((id) => id !== choice.id) : [...chosen, choice.id])
                          }}
                        >
                          <span className={styles.packText}>
                            <span className={styles.packTitle}>{shortTitle(choice.title)}</span>
                            {choice.questionCount ? <span className={styles.packMeta}>{choice.questionCount} soru</span> : null}
                          </span>
                          <span className={styles.packToggle}>{added ? <CheckIcon size={18} /> : <PlusIcon size={18} />}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </fieldset>
              <p className={text.hint}>
                {chosen.length === 0
                  ? 'Gideceğin yerlerin paketine dokun. Paketler seyahatte oynanan bilgi yarışmasını ve tahmin sorularını getirir.'
                  : chosen.length === 1
                    ? 'İşaretli paket seyahatle birlikte iner. İstemezsen dokunup çıkarabilirsin.'
                    : 'İşaretli paketler seyahatle birlikte iner. İstemediğine dokunup çıkarabilirsin.'}
              </p>
            </>
          ) : !online || listProblem ? (
            <>
              {listProblem && online && <p className={text.hint}>{listProblem}</p>}
              <p className={styles.later}>
                <CloudIcon />
                <span>
                  {/* Online with a failed list the sentence about the connection would not be true. */}
                  {!online && 'İnternet yok. '}
                  {place} için bir soru paketi varsa internete bağlanınca kendiliğinden iner.
                </span>
              </p>
              <p className={text.hint}>Seyahatini şimdi oluşturabilirsin.</p>
            </>
          ) : (
            <p className={text.hint}>{offered === undefined ? 'Paketler aranıyor…' : 'Bu destinasyon için paket yok.'}</p>
          )}
        </>
      )}

    </Screen>
  )
}
