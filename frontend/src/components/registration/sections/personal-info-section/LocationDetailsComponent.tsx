import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Country, State, City } from 'react-country-state-city/dist/esm/types'
import { TextField } from '../../TextField'
import { SearchableSelectField } from '../../SearchableSelectField'
import syriaModernFlag from '@assets/flags/syria-modern.svg'
import type { RegistrationFormData } from '../../../../types/registration'

const countryStateCityModulePromise = import('react-country-state-city')

type LocationDetailsComponentProps = {
  data: RegistrationFormData
  onFieldChange: (field: keyof RegistrationFormData, value: string) => void
}

export function LocationDetailsComponent({ data, onFieldChange }: LocationDetailsComponentProps) {
  const [showAddressField, setShowAddressField] = useState(false)
  const [countries, setCountries] = useState<Country[]>([])
  const [stateData, setStateData] = useState<{ country: number; rows: State[] }>({ country: 0, rows: [] })
  const [cityData, setCityData] = useState<{ country: number; region: number; rows: City[] }>({ country: 0, region: 0, rows: [] })
  const [locationError, setLocationError] = useState('')
  const hasCity = data.city.trim().length > 0

  const arabicRegionNames = useMemo(() => {
    return typeof Intl !== 'undefined' && 'DisplayNames' in Intl
      ? new Intl.DisplayNames(['ar'], { type: 'region' })
      : null
  }, [])

  useEffect(() => {
    let isActive = true

    countryStateCityModulePromise.then(({ GetCountries }) => GetCountries()).then((nextCountries) => {
      if (!isActive) return
      setCountries(nextCountries)
      setLocationError('')
    }).catch(() => { if (isActive) setLocationError('تعذّر تحميل خيارات الموقع. تحقّق من الاتصال وأعد فتح الصفحة، ولن تتغير بياناتك المحفوظة.') })

    return () => {
      isActive = false
    }
  }, [])

  const selectedCountryId = countries.find(country => country.iso2.toLowerCase() === data.country.trim().toLowerCase())?.id || 0
  const states = useMemo(() => stateData.country === selectedCountryId ? stateData.rows : [], [stateData, selectedCountryId])

  useEffect(() => {
    let isActive = true

    if (!selectedCountryId) {
      return
    }

    countryStateCityModulePromise.then(({ GetState }) => GetState(selectedCountryId)).then((nextStates) => {
      if (!isActive) return
      setStateData({ country: selectedCountryId, rows: nextStates })
      setLocationError('')
    }).catch(() => { if (isActive) setLocationError('تعذّر تحميل خيارات الموقع. تحقّق من الاتصال وأعد فتح الصفحة، ولن تتغير بياناتك المحفوظة.') })

    return () => {
      isActive = false
    }
  }, [selectedCountryId])

  const selectedStateId = states.find(state => state.name.trim().toLowerCase() === data.region.trim().toLowerCase())?.id || 0

  useEffect(() => {
    let isActive = true

    if (!selectedCountryId || !selectedStateId) {
      return
    }

    countryStateCityModulePromise
      .then(({ GetCity }) => GetCity(selectedCountryId, selectedStateId))
      .then((nextCities) => {
        if (!isActive) return
        setCityData({ country: selectedCountryId, region: selectedStateId, rows: nextCities })
        setLocationError('')
      }).catch(() => { if (isActive) setLocationError('تعذّر تحميل خيارات الموقع. تحقّق من الاتصال وأعد فتح الصفحة، ولن تتغير بياناتك المحفوظة.') })

    return () => {
      isActive = false
    }
  }, [selectedCountryId, selectedStateId])

  const cities = useMemo(() => cityData.country === selectedCountryId && cityData.region === selectedStateId ? cityData.rows : [], [cityData, selectedCountryId, selectedStateId])

  const handleCountryChange = (value: string) => {
    onFieldChange('country', value)
    if (value !== data.country) {
      setShowAddressField(false)
      onFieldChange('region', '')
      onFieldChange('city', '')
      onFieldChange('address', '')
    }
  }

  const handleCountrySelect = (country: Country) => {
    handleCountryChange(country.iso2.toUpperCase())
  }

  const handleStateSelect = (state: State) => {
    setShowAddressField(false)
    onFieldChange('region', state.name)
    onFieldChange('city', '')
    onFieldChange('address', '')
  }

  const handleCitySelect = (city: City) => {
    onFieldChange('city', city.name)
  }

  const getArabicCountryName = useCallback((country: Country) => {
    if (country.iso2.toLowerCase() === 'il') {
      return 'فلسطين المحتلة'
    }

    const localizedName = arabicRegionNames?.of(country.iso2.toUpperCase())
    return localizedName && localizedName !== country.iso2.toUpperCase() ? localizedName : country.name
  }, [arabicRegionNames])

  const selectedCountry = countries.find((country) => country.id === selectedCountryId)

  const countryOptions = useMemo(
    () =>
      countries.map((country) => ({
        value: String(country.id),
        label: getArabicCountryName(country),
        leftAdornment:
          country.iso2.toLowerCase() === 'sy' ? (
            <img src={syriaModernFlag} alt="" className="h-4.5 w-4.5 rounded-sm object-cover" />
          ) : (
            country.emoji
          ),
        rightAdornment: `+${country.phone_code}`,
        searchText: `${country.name} ${country.iso2} ${country.iso3} ${country.phone_code}`,
      })),
    [countries, getArabicCountryName],
  )

  const stateOptions = useMemo(
    () =>
      (selectedCountryId ? states : []).map((state) => ({
        value: String(state.id),
        label: state.name,
        searchText: state.state_code,
      })),
    [states, selectedCountryId],
  )

  const cityOptions = useMemo(
    () =>
      (selectedStateId ? cities : []).map((city) => ({
        value: city.name,
        label: city.name,
      })),
    [cities, selectedStateId],
  )

  return (
    <div className="min-w-0 space-y-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-4 md:col-span-2 md:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">تفاصيل الموقع</p>
      {locationError && <p role="alert" className="text-sm text-amber-800">{locationError}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <SearchableSelectField
          id="country"
          label="الدولة"
          required
          placeholder="ابحث واختر دولتك"
          value={selectedCountry ? String(selectedCountry.id) : ''}
          options={countryOptions}
          onChange={(nextValue) => {
            if (!nextValue) {


              handleCountryChange('')
              return
            }

            const country = countries.find((item) => String(item.id) === nextValue)
            if (country) {
              handleCountrySelect(country)
            }
          }}
        />

        {selectedCountryId > 0 && (
          <SearchableSelectField
            id="state"
            label="الولاية / المحافظة"
            required
            placeholder="ابحث واختر الولاية / المحافظة"
            value={selectedStateId ? String(selectedStateId) : ''}
            options={stateOptions}
            onChange={(nextValue) => {
              if (!nextValue) {

                onFieldChange('region', '')
                onFieldChange('city', '')
                onFieldChange('address', '')
                return
              }

              const state = states.find((item) => String(item.id) === nextValue)
              if (state) {
                handleStateSelect(state)
              }
            }}
          />
        )}

        {selectedCountryId > 0 && selectedStateId > 0 && (
          <SearchableSelectField
            id="city"
            label="المدينة"
            placeholder="ابحث واختر المدينة"
            value={data.city}
            options={cityOptions}
            onChange={(nextValue) => {
              if (!nextValue) {
                setShowAddressField(false)
                onFieldChange('city', '')
                onFieldChange('address', '')
                return
              }

              const city = cities.find((item) => item.name === nextValue)
              if (city) {
                handleCitySelect(city)
              }
            }}
          />
        )}

        {selectedCountryId > 0 && selectedStateId > 0 && (
          <div className="flex flex-col gap-2 text-sm font-medium text-slate-700">
            <span className="opacity-50">العنوان (اختياري)</span>
            <button
              type="button"
              onClick={() => {
                if (!hasCity) {
                  return
                }

                setShowAddressField((current) => {
                  const next = !current
                  if (!next) {
                    onFieldChange('address', '')
                  }
                  return next
                })
              }}
              className="h-8 w-fit rounded-md border border-slate-300 px-2 text-xs text-slate-700 opacity-50 transition hover:opacity-80 disabled:cursor-not-allowed"
              disabled={!hasCity}
            >
              {showAddressField ? 'إخفاء العنوان' : 'إضافة عنوان'}
            </button>
          </div>
        )}

        {showAddressField && hasCity && (
          <div className="md:col-span-2">
            <TextField
              id="address"
              label="العنوان"
              value={data.address}
              onChange={(value) => onFieldChange('address', value)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
