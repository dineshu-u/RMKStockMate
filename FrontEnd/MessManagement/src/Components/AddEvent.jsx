import { API_BASE_URL } from '../utils/apiBase';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import axios from 'axios';
import Swal from 'sweetalert2';
import dayjs from 'dayjs';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { getDraft } from '../utils/drafts';
import { useAutoDraft } from '../utils/useAutoDraft';
import { FaExclamationCircle, FaPlus, FaTrash, FaTimes } from 'react-icons/fa';
import SearchableSelect from './SearchableSelect';
import {
  INSTITUTIONS,
  MEAL_TYPES,
  ITEM_TYPES,
  INSTITUTION_ENDPOINT,
  EVENT_ITEM_ENDPOINT,
  MEAL_TYPE_ENDPOINT,
  normalizeMealTypes,
  createMealSection,
  deriveDayFromDate,
  sanitizePeopleInput,
  addMeal,
  updateMeal,
  removeMeal,
  createItemRow,
  addItem,
  updateItem,
  removeItem,
  normalizeInstitutions,
  normalizeEventItems,
  eventItemIdSet,
  normalizeItemName,
  validateEventItemDraft,
  validateEventForm,
  buildEventPayload,
  dietTypeForItemType,
  filterEventItemsByDietType,
} from '../utils/eventForm';
import { searchItems, createFuzzyFilter } from '../utils/itemSearch';
import {
  EVENT_MENU_SECTIONS,
  classifyEventItemSection,
  eventSectionTypeForKey,
} from '../utils/eventMenuSections';

const API_URL = API_BASE_URL;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1000px;
  margin: 20px auto;
  padding: 20px;
  border-radius: 8px;
  background: #ffffff;
  box-sizing: border-box;

  @media (max-width: 768px) {
    margin: 8px auto;
    padding: 12px;
    width: 100%;
  }
`;

const Section = styled.div`
  margin-bottom: 8px;
`;

const Heading = styled.h1`
  font-size: 1.4rem;
  font-weight: bold;
  margin: 0 0 16px 0;
  color: #164863;
`;

const SectionTitle = styled.h2`
  font-size: 1.2rem;
  font-weight: bold;
  margin: 0 0 6px 0;
  color: #164863;
`;

const Hint = styled.p`
  margin: 0 0 12px 0;
  color: #64748b;
  font-size: 0.82rem;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 14px;
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`;

const Label = styled.label`
  font-weight: bold;
  color: #164863;
  font-size: 0.9rem;
`;

const Input = styled.input`
  padding: 10px;
  border: 1px solid ${(p) => (p['aria-invalid'] ? '#d9534f' : '#ccc')};
  border-radius: 4px;
  font-size: 1rem;
  background: white;
  width: 100%;
  box-sizing: border-box;

  &:focus {
    border-color: #007bff;
    outline: none;
    box-shadow: 0 0 5px #164863;
  }

  &:read-only {
    background: #f4f4f4;
    color: #334155;
  }
`;

const ErrorText = styled.p`
  margin: 0;
  color: #b00020;
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 5px;
`;

const Banner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border: 1px solid #f0c36d;
  border-left: 5px solid #f0c36d;
  background: #fffbf0;
  color: #7a5b00;
  border-radius: 6px;
  padding: 10px 14px;
  font-size: 0.88rem;
  margin-bottom: 12px;

  button {
    border: 1px solid #164863;
    background: white;
    color: #164863;
    border-radius: 16px;
    padding: 4px 14px;
    font-size: 0.82rem;
    cursor: pointer;
  }
`;

const MealSection = styled.div`
  border: 1px solid #ddd;
  padding: 14px;
  border-radius: 8px;
  margin-bottom: 14px;
  background-color: #ffffff;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.05);
  scroll-margin-top: 90px;
`;

const MealHeader = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 10px;
  border-bottom: 1px solid #eee;

  .meal-type {
    width: 190px;
  }

  @media (max-width: 768px) {
    .meal-type {
      width: 100%;
      flex: 1 1 100%;
      min-width: 0;
    }
  }
`;

const ItemCount = styled.span`
  color: #64748b;
  font-size: 0.82rem;
  margin-left: auto;
`;

const ItemGrid = styled.div`
  display: grid;
  grid-template-columns:
    minmax(0, 1fr)
    130px;
  gap: 12px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #f1f5f9;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
    gap: 8px;
    padding: 14px 0;
  }
`;

const ItemGridHead = styled(ItemGrid)`
  border-bottom: 1px solid #ddd;
  padding: 6px 0;
  color: #164863;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;

  @media (max-width: 720px) {
    display: none;
  }
`;

// Event Menu section rows inside one meal, in canonical order:
// Sweets (top, centered) -> Non-Veg | Veg (middle row) ->
// Common Items (centered) -> Desserts (bottom, centered).
// Rows keep the flat mealSections state; they are only grouped for display.
const MenuRows = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 6px;
`;

const MenuSectionCard = styled.div`
  border: 1px solid #dbe6ef;
  border-radius: 10px;
  padding: 14px 16px 12px;
  background: #ffffff;
  min-width: 0;
`;

const MenuSectionTitle = styled.h3`
  font-size: 1.05rem;
  font-weight: 700;
  color: ${(p) => p.$color || '#164863'};
  margin: 0 0 8px 0;
`;

const MenuSectionHint = styled.p`
  margin: 0 0 8px 0;
  color: #64748b;
  font-size: 0.95rem;
`;

const MenuMiddleRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  align-items: start;

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const Cell = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

// On desktop each row is identified by the column header, so the per-field label
// is only visually hidden (still exposed to screen readers); on mobile the row
// stacks and the labels become visible.
const CellLabel = styled(Label)`
  @media (min-width: 721px) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
`;

const Button = styled.button`
  padding: 8px 14px;
  cursor: pointer;
  background-color: #164863;
  text-align: center;
  color: white;
  border: none;
  border-radius: 20px;
  font-size: 0.875rem;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: background-color 0.3s, transform 0.2s;

  &:hover:not(:disabled) {
    background-color: #1d4f6f;
    transform: scale(1.03);
  }

  &:disabled {
    background-color: #94a3b8;
    cursor: not-allowed;
  }
`;

const GhostButton = styled(Button)`
  background-color: #ffffff;
  color: #164863;
  border: 1px solid #164863;

  &:hover:not(:disabled) {
    background-color: #eef4f8;
  }
`;

const DangerButton = styled(Button)`
  background-color: #ffffff;
  color: #b00020;
  border: 1px solid #e2a0a8;
  border-radius: 8px;
  padding: 8px 10px;

  &:hover:not(:disabled) {
    background-color: #fdf2f3;
  }
`;

const RemoveButton = styled(Button)`
  background-color: #ffffff;
  color: #b00020;
  border: 1px solid #e2a0a8;
  border-radius: 6px;
  padding: 9px 10px;

  &:hover:not(:disabled) {
    background-color: #fdf2f3;
  }
`;

const SubmitButton = styled(Button)`
  background-color: #4caf50;
  border-radius: 6px;
  padding: 11px 26px;
  font-size: 1rem;

  &:hover:not(:disabled) {
    background-color: #45a049;
  }
`;

const Actions = styled.div`
  display: flex;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 4px;
`;

const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`;

// --- inline "add event item" dialog -----------------------------------------

const ModalBackdrop = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 60;
`;

const ModalPanel = styled.div`
  background: #ffffff;
  border-radius: 10px;
  padding: 18px 20px 16px;
  width: 100%;
  max-width: 430px;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  gap: 12px;

  @media (max-width: 768px) {
    width: 95vw;
    max-width: 95vw;
    max-height: 90vh;
    overflow-y: auto;
  }
`;

const ModalTitle = styled.h3`
  margin: 0;
  font-size: 1.05rem;
  color: #164863;
`;

const ModalActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 2px;
`;

const ItemError = ({ id, message }) =>
  message ? (
    <ErrorText id={id} role="alert">
      <FaExclamationCircle aria-hidden="true" /> {message}
    </ErrorText>
  ) : null;

const formatApiError = (error, fallback = 'There was an error submitting the form. Please try again.') => {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  return data.message || data.error || fallback;
};

const AddEvent = () => {
  const { id: editEventId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const isEditMode = Boolean(editEventId);

  const [eventName, setEventName] = useState('');
  const [institution, setInstitution] = useState([]); // multi-select: array of institution names
  const [eventDate, setEventDate] = useState(null);
  const [noOfPeople, setNoOfPeople] = useState('');
  const [mealSections, setMealSections] = useState([createMealSection()]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [dbBaselinePayload, setDbBaselinePayload] = useState(null);
  const draftKey = isEditMode ? `edit_event_${editEventId}` : 'add_event';

  // Applies a saved event (DB row / router state) to the form and returns
  // the matching draft-shaped snapshot, used as the auto-save baseline.
  const applyEventToForm = useCallback((ev) => {
    if (!ev) return null;
    const eventNameValue = ev.event_name || '';
    const institutionValue = Array.isArray(ev.institution)
      ? ev.institution
      : String(ev.institution || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    const eventDateValue = ev.event_date ? String(ev.event_date).slice(0, 10) : null;
    const noOfPeopleValue = ev.no_of_people ? String(ev.no_of_people) : '';
    // Stored type -> canonical section type (Sweets/Desserts included);
    // unknown legacy values still land in Common, as before.
    const normalizeItemType = (item) =>
      eventSectionTypeForKey(classifyEventItemSection(item));

    const meals = Array.isArray(ev.meal_details) ? ev.meal_details : [];
    const sections =
      meals.length > 0
        ? meals.map((m, idx) => ({
            uid: `edit-meal-${idx}`,
            id: `edit-meal-${idx}`,
            mealType: m.mealType || 'Breakfast',
            meal_time: (() => {
              const raw = String(m.meal_time || '').trim();
              const match = raw.match(/^(\d{1,2}:\d{2})(?::\d{2})?$/);
              return match ? match[1].padStart(5, '0') : raw;
            })(),
            items: (Array.isArray(m.items) ? m.items : []).map((it, iIdx) => ({
              uid: `edit-item-${idx}-${iIdx}`,
              id: `edit-item-${idx}-${iIdx}`,
              itemId: it.itemId || null,
              name: it.name || '',
              quantity: it.quantity || '',
              type: normalizeItemType(it),
            })),
          }))
        : [createMealSection()];

    setEventName(eventNameValue);
    setInstitution(institutionValue);
    setEventDate(eventDateValue ? dayjs(eventDateValue) : null);
    setNoOfPeople(noOfPeopleValue);
    setMealSections(sections);

    return {
      eventName: eventNameValue,
      institution: institutionValue,
      eventDate: eventDateValue,
      noOfPeople: noOfPeopleValue,
      mealSections: sections,
    };
  }, []);

  const blankDraftPayload = useMemo(
    () => ({
      eventName: '',
      institution: [],
      eventDate: null,
      noOfPeople: '',
      mealSections: [createMealSection()],
    }),
    []
  );
  const draftPayload = useMemo(
    () => ({
      eventName,
      institution,
      eventDate: eventDate && eventDate.format ? eventDate.format('YYYY-MM-DD') : null,
      noOfPeople,
      mealSections,
    }),
    [eventName, institution, eventDate, noOfPeople, mealSections]
  );
  const isDraftEmpty =
    !String(eventName || '').trim() &&
    (!Array.isArray(institution) || institution.length === 0) &&
    !eventDate &&
    !String(noOfPeople || '').trim() &&
    mealSections.every(
      (section) =>
        !section.mealType &&
        !section.meal_time &&
        (section.items || []).every((item) => !item.itemId && !item.name && !item.type)
    );

  // Silent auto-save: enabled only after hydration below finishes.
  const { clearDraft } = useAutoDraft({
    formType: draftKey,
    payload: draftPayload,
    isEmpty: isDraftEmpty,
    enabled: isHydrated,
    baselinePayload: isEditMode ? dbBaselinePayload : blankDraftPayload,
  });

  // Hydration, in order: (edit) load the DB event and remember it as the
  // baseline, then fetch the draft so it overrides the DB state. Only then
  // enable auto-save, so the initial empty state never overwrites a draft.
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      if (isEditMode) {
        let baseline = blankDraftPayload;
        try {
          const ev = location.state?.eventData
            ?? (await axios.get(`${API_URL}/event/eventdetail?eventId=${editEventId}`)).data;
          if (!cancelled) {
            baseline = applyEventToForm(ev) ?? baseline;
            setDbBaselinePayload(baseline);
          }
        } catch (err) {
          console.warn('[drafts] Could not load the event for editing.', err);
          if (!cancelled) setDbBaselinePayload(baseline);
        }
      }

      try {
        const res = await getDraft(draftKey);
        if (!cancelled && res?.exists && res.payload) {
          const p = res.payload;
          if (p.eventName !== undefined) setEventName(p.eventName);
          if (Array.isArray(p.institution)) setInstitution(p.institution);
          if (p.eventDate) setEventDate(dayjs(p.eventDate));
          if (p.noOfPeople !== undefined) setNoOfPeople(p.noOfPeople);
          if (Array.isArray(p.mealSections) && p.mealSections.length > 0) {
            setMealSections(p.mealSections);
          }
        }
      } catch (err) {
        console.warn('[drafts] Could not restore the event draft.', err);
      }

      if (!cancelled) setIsHydrated(true);
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    isEditMode,
    editEventId,
    location.state,
    draftKey,
    blankDraftPayload,
    applyEventToForm,
  ]);

  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Institutions: loaded from the existing attendance config endpoint (the app's
  // single source of institution names), with the approved list as fallback.
  const [institutions, setInstitutions] = useState(INSTITUTIONS);
  const [institutionsLoading, setInstitutionsLoading] = useState(true);
  const [institutionsNotice, setInstitutionsNotice] = useState('');

  // Event items: the event meal ingredient catalogue (GET /eventItems). Kept
  // separate from the inventory master list on purpose.
  const [eventItems, setEventItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState('');

  // The inline "add a missing item" dialog. null when closed.
  const [addItemDraft, setAddItemDraft] = useState(null);

  // Meal types: loaded from the meal_types table (GET /event/meal-types);
  // the built-in defaults stay in place if that load fails.
  const [mealTypeOptions, setMealTypeOptions] = useState(MEAL_TYPES);
  // Meal Type is a single searchable combobox (same SearchableSelect as
  // the item fields): options are the saved meal types, typing filters
  // them with the shared fuzzy helper, and a non-matching typed name
  // offers the inline "+ Add ..." create row.
  const mealTypeSelectOptions = useMemo(
    () => mealTypeOptions.map((name) => ({ value: name, label: name })),
    [mealTypeOptions]
  );
  const mealTypeFilterFn = useCallback(
    (options, query) => createFuzzyFilter(options, [{ name: 'label', weight: 1 }])(query),
    []
  );
  // A section whose saved type is not in the loaded list (older event)
  // keeps it as an option so it never disappears from the dropdown.
  const mealTypeOptionsFor = (current) => {
    if (!current) return mealTypeSelectOptions;
    return mealTypeSelectOptions.some((o) => o.value.toLowerCase() === current.toLowerCase())
      ? mealTypeSelectOptions
      : [...mealTypeSelectOptions, { value: current, label: current }];
  };

  // Rapid item entry: after Enter on a filled item row adds a new empty
  // row in the same section, this holds the new row's item-input id until
  // the re-render lands, when the effect below focuses it so typing can
  // continue without the mouse.
  const [pendingItemFocusId, setPendingItemFocusId] = useState(null);

  useEffect(() => {
    if (!pendingItemFocusId) return;
    const element = document.getElementById(pendingItemFocusId);
    if (element) {
      element.focus();
      setPendingItemFocusId(null);
    }
  }, [pendingItemFocusId, mealSections]);

  const mealsRef = useRef(null);
  // Synchronous guard: `submitting` state alone cannot stop a second submit that
  // happens before React re-renders the disabled button.
  const submitLockRef = useRef(false);

  const day = deriveDayFromDate(eventDate);

  const loadInstitutions = useCallback(async () => {
    setInstitutionsLoading(true);
    setInstitutionsNotice('');
    try {
      const response = await axios.get(`${API_URL}${INSTITUTION_ENDPOINT}`);
      setInstitutions(normalizeInstitutions(response.data));
    } catch (error) {
      console.error('Error fetching institutions:', error);
      setInstitutions(INSTITUTIONS);
      setInstitutionsNotice('Could not load institutions from the server; showing the approved list.');
    } finally {
      setInstitutionsLoading(false);
    }
  }, []);

  const loadEventItems = useCallback(async () => {
    setItemsLoading(true);
    setItemsError('');
    try {
      const response = await axios.get(`${API_URL}${EVENT_ITEM_ENDPOINT}`);
      setEventItems(normalizeEventItems(response.data));
    } catch (error) {
      console.error('Error fetching event items:', error);
      setEventItems([]);
      setItemsError('Could not load the event item list. Check the server connection and retry.');
    } finally {
      setItemsLoading(false);
    }
  }, []);

  const loadMealTypes = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}${MEAL_TYPE_ENDPOINT}`);
      setMealTypeOptions(normalizeMealTypes(response.data));
    } catch (error) {
      console.error('Error fetching meal types:', error);
      // Keep the built-in defaults so the form stays usable.
    }
  }, []);

  useEffect(() => {
    loadInstitutions();
    loadEventItems();
    loadMealTypes();
  }, [loadInstitutions, loadEventItems, loadMealTypes]);

  // Escape closes the add-item dialog; the event form underneath is untouched.
  useEffect(() => {
    if (!addItemDraft) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setAddItemDraft(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [addItemDraft]);

  const institutionOptions = useMemo(
    () => institutions.map((name) => ({ value: name, label: name })),
    [institutions]
  );

  // The option value is the catalogue id (as a string, because a DOM value is a
  // string); the label is the name. Identity is never the display name.
  const itemOptions = useMemo(
    () =>
      eventItems.map((item) => ({
        value: String(item.id),
        label: item.name,
      })),
    [eventItems]
  );

  const allowedItemIds = useMemo(() => eventItemIdSet(eventItems), [eventItems]);

  // Strict per-section dropdown options: each section shows only
  // catalogue items whose diet_type matches that section. Fuzzy search
  // still runs inside the filtered list (itemFilterFn intersects its
  // ranking with the options it is handed). A row's current selection is
  // unioned in per-row (see renderItemRow) so items saved on older
  // events stay visible even if their catalogue diet_type differs.
  const optionsByDietType = useMemo(() => {
    const byDiet = {};
    ['sweet', 'non_veg', 'veg', 'common', 'dessert'].forEach((dietType) => {
      byDiet[dietType] = filterEventItemsByDietType(eventItems, dietType).map((item) => ({
        value: String(item.id),
        label: item.name,
      }));
    });
    return byDiet;
  }, [eventItems]);

  // Ranked client-side filtering (no request per keystroke: the whole catalogue
  // is already loaded and the app already filters lists client-side).
  const itemFilterFn = useCallback(
    (options, query) => {
      const matches = searchItems(eventItems, query).slice(0, 50);
      const rank = new Map(matches.map((m, index) => [m.id, index]));
      return options
        .filter((option) => rank.has(Number(option.value)))
        .sort((a, b) => rank.get(Number(a.value)) - rank.get(Number(b.value)));
    },
    [eventItems]
  );

  const formState = { eventName, institution, eventDate, noOfPeople, mealSections };

  const { errors } = useMemo(
    () =>
      validateEventForm(
        { eventName, institution, eventDate, noOfPeople, mealSections },
        allowedItemIds,
        institutions
      ),
    [eventName, institution, eventDate, noOfPeople, mealSections, allowedItemIds, institutions]
  );

  // Errors are only shown after the first submit attempt, then stay live so a
  // corrected field clears immediately.
  const shownErrors = submitAttempted ? errors : null;

  const scrollToRef = useCallback((ref) => {
    if (!ref) return;
    if (ref === 'meals') {
      mealsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const element = document.getElementById(
      ref === 'eventName'
        ? 'event-name'
        : ref === 'institution'
          ? 'event-institution'
          : ref === 'eventDate'
            ? 'event-date'
            : ref === 'noOfPeople'
              ? 'event-people'
              : `meal-${ref}`
    );
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.focus?.({ preventScroll: true });
    }
  }, []);

  // Selecting an item stores its catalogue id and copies the item's display
  // name onto the row.
  const handleItemSelect = (mealUid, itemUid, selectedValue) => {
    const chosen = eventItems.find((item) => String(item.id) === String(selectedValue));
    setMealSections((prev) =>
      updateItem(prev, mealUid, itemUid, {
        itemId: chosen ? chosen.id : '',
        name: chosen ? chosen.name : '',
      })
    );
  };

  const openAddItem = (mealUid, itemUid, query) => {
    // The new catalogue item inherits the section of the row that opened
    // the dialog, so it lands in that section's filtered dropdown.
    const targetRow = mealSections
      .find((m) => m.uid === mealUid)
      ?.items.find((i) => i.uid === itemUid);
    setAddItemDraft({
      mealUid,
      itemUid,
      name: normalizeItemName(query),
      diet_type: dietTypeForItemType(targetRow?.type),
      errors: { name: '' },
      saving: false,
      error: '',
    });
  };

  const handleAddItemField = (patch) => {
    setAddItemDraft((prev) => (prev ? { ...prev, ...patch, error: '' } : prev));
  };

  // Inline create from the Meal Type combobox: saves the typed name via
  // POST /event/meal-types, refreshes the options, and selects it in
  // this section right away (the combobox closes itself on create).
  const handleCreateMealType = async (mealUid, rawName) => {
    const name = normalizeItemName(rawName);
    if (!name) return;
    if (name.length > 100) {
      toast.error('Meal type must be 100 characters or fewer.');
      return;
    }
    try {
      const response = await axios.post(`${API_URL}${MEAL_TYPE_ENDPOINT}`, { name });
      const savedName = normalizeItemName(response.data?.mealType?.name || name);
      setMealTypeOptions((prev) =>
        normalizeMealTypes({
          mealTypes: [...prev.map((n) => ({ name: n })), { name: savedName }],
        })
      );
      setMealSections((prev) => updateMeal(prev, mealUid, { mealType: savedName }));
      if (response.data?.duplicate) {
        toast.info(response.data.message || `"${savedName}" is already in the meal type list.`);
      } else {
        toast.success(`"${savedName}" added to the meal type list.`);
      }
    } catch (error) {
      console.error('Error saving custom meal type:', error);
      toast.error(
        error?.response?.data?.message ||
          'Could not save the meal type. Please check the connection and try again.'
      );
    }
  };

  const handleSaveNewItem = async () => {
    if (!addItemDraft || addItemDraft.saving) return;

    const validation = validateEventItemDraft({ name: addItemDraft.name });
    if (!validation.valid) {
      setAddItemDraft((prev) => (prev ? { ...prev, errors: validation.errors } : prev));
      return;
    }

    setAddItemDraft((prev) => (prev ? { ...prev, saving: true, error: '' } : prev));

    try {
      const response = await axios.post(`${API_URL}${EVENT_ITEM_ENDPOINT}`, {
        name: validation.name,
        diet_type: addItemDraft.diet_type || 'common',
      });

      const created = normalizeEventItems({ items: [response.data?.item] })[0];
      if (!created) throw new Error('The server did not return the saved item.');

      // Refresh the catalogue locally (without re-fetching) so the new item is
      // immediately selectable; a duplicate response is already in the list.
      setEventItems((prev) =>
        prev.some((item) => item.id === created.id)
          ? prev
          : [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );

      // Select it in the row that opened the dialog. Everything else - other
      // meals, other rows, and every event field - is left as it was.
      setMealSections((prev) =>
        updateItem(prev, addItemDraft.mealUid, addItemDraft.itemUid, {
          itemId: created.id,
          name: created.name,
        })
      );

      if (response.data?.duplicate) {
        toast.info(response.data.message || 'That item already existed; it has been selected.');
      } else {
        toast.success(`"${created.name}" added to the event item list.`);
      }

      setAddItemDraft(null);
    } catch (error) {
      console.error('Error creating event item:', error);
      // Keep the typed name so the user can retry.
      setAddItemDraft((prev) =>
        prev
          ? {
              ...prev,
              saving: false,
              error: formatApiError(error, 'Could not save the item. Please try again.'),
            }
          : prev
      );
    }
  };

  // One-click removal: no confirmation popup for individual item rows.
  // (Confirmations remain for deleting a whole meal below, for saved
  // events in EventDetail, and for permanent deletes in Recently
  // Deleted -- those are untouched.)
  const handleDeleteItem = (mealUid, itemUid) => {
    setMealSections((prev) => removeItem(prev, mealUid, itemUid));
  };

  // Deleting a whole meal section wipes every row in it, so it asks
  // first (Swal, matching the rest of the app) and only removes the
  // section after the user confirms. Single item rows above stay
  // instant one-click removals with no popup.
  const handleDeleteMeal = async (mealUid) => {
    const meal = mealSections.find((s) => s.uid === mealUid);
    const mealName = meal?.mealType ? String(meal.mealType) : '';
    const result = await Swal.fire({
      title: 'Delete this meal?',
      text: mealName
        ? `Delete the "${mealName}" meal and all its items? This action cannot be undone.`
        : 'Delete this meal and all its items? This action cannot be undone.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, Delete Meal',
      cancelButtonText: 'Cancel',
    });
    if (!result.isConfirmed) return;
    setMealSections((prev) => removeMeal(prev, mealUid));
  };

  const resetForm = () => {
    setEventName('');
    setInstitution([]);
    setEventDate(null);
    setNoOfPeople('');
    setMealSections([createMealSection()]);
    setSubmitAttempted(false);
    setAddItemDraft(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLockRef.current) return; // guards against duplicate submissions
    submitLockRef.current = true;

    try {
      setSubmitAttempted(true);

      if (itemsError) {
        toast.error('The event item list is unavailable. Retry loading the items before submitting.');
        return;
      }

      const result = validateEventForm(formState, allowedItemIds, institutions);
      if (!result.valid) {
        scrollToRef(result.firstInvalidRef);
        toast.error('Please fix the highlighted fields before submitting.');
        return;
      }

      const payload = buildEventPayload(formState);
      setSubmitting(true);
      try {
        if (isEditMode) {
          await axios.put(`${API_URL}/event/${editEventId}`, payload);
          await clearDraft(draftPayload);
          toast.success('Event updated successfully.');
          navigate(`/dashboard/eventlist/${editEventId}`);
        } else {
          await axios.post(`${API_URL}/event/addevent`, payload);
          toast.success('Event added successfully.');
          await clearDraft(blankDraftPayload);
          window.scrollTo({ top: 0, behavior: 'smooth' });
          resetForm();
        }
      } catch (error) {
        console.error('Error submitting the event:', error);
        // Entered values are preserved so the user can retry without retyping.
        toast.error(formatApiError(error));
      }
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const catalogueEmpty = !itemsLoading && !itemsError && eventItems.length === 0;

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Form onSubmit={handleSubmit} noValidate>
        <Section>
          <Heading>Event Details</Heading>
          <Grid>
            <FormGroup>
              <Label htmlFor="event-name">Event Name *</Label>
              <Input
                id="event-name"
                type="text"
                name="eventName"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                aria-invalid={shownErrors?.eventName ? true : undefined}
                aria-describedby={shownErrors?.eventName ? 'event-name-error' : undefined}
                required
              />
              <ItemError id="event-name-error" message={shownErrors?.eventName} />
            </FormGroup>

            <FormGroup>
              <Label htmlFor="event-institution" id="event-institution-label">
                Institution *
              </Label>
              <SearchableSelect
                id="event-institution"
                multiple
                value={institution}
                onChange={setInstitution}
                options={institutionOptions}
                placeholder={institutionsLoading ? 'Loading institutions…' : 'Search & select institutions'}
                required
                loading={institutionsLoading}
                loadError={institutionsNotice}
                onRetry={loadInstitutions}
                invalid={!!shownErrors?.institution}
                describedBy={shownErrors?.institution ? 'event-institution-error' : undefined}
              />
              <ItemError id="event-institution-error" message={shownErrors?.institution} />
            </FormGroup>

            <FormGroup>
              <Label htmlFor="event-date">Event Date *</Label>
              <AppDatePicker
                value={eventDate}
                onChange={(newValue) =>
                  setEventDate(newValue && dayjs(newValue).isValid() ? newValue : null)
                }
                format="DD-MM-YYYY"
                slotProps={{
                  textField: {
                    id: 'event-date',
                    size: 'small',
                    fullWidth: true,
                    error: !!shownErrors?.eventDate,
                    helperText: shownErrors?.eventDate || undefined,
                  },
                }}
              />
            </FormGroup>

            <FormGroup>
              <Label htmlFor="event-day">Day</Label>
              <Input
                id="event-day"
                type="text"
                value={day}
                readOnly
                aria-readonly="true"
                placeholder="Auto-calculated from the date"
              />
              <VisuallyHidden aria-live="polite">
                {day ? `Day set to ${day}` : 'No day selected'}
              </VisuallyHidden>
            </FormGroup>

            <FormGroup>
              <Label htmlFor="event-people">Number of People *</Label>
              <Input
                id="event-people"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={noOfPeople}
                onChange={(e) => setNoOfPeople(sanitizePeopleInput(e.target.value))}
                aria-invalid={shownErrors?.noOfPeople ? true : undefined}
                aria-describedby={shownErrors?.noOfPeople ? 'event-people-error' : undefined}
                required
              />
              <ItemError id="event-people-error" message={shownErrors?.noOfPeople} />
            </FormGroup>
          </Grid>
        </Section>

        <Section ref={mealsRef} id="event-meals">
          <SectionTitle>Meal Details</SectionTitle>

          {itemsLoading && <Banner>Loading event items…</Banner>}
          {!itemsLoading && itemsError && (
            <Banner>
              <span role="alert">{itemsError}</span>
              <button type="button" onClick={loadEventItems}>
                Retry
              </button>
            </Banner>
          )}
          {catalogueEmpty && (
            <Banner>
              <span>
                The event item list is empty. Type an item name in the Item box below and choose{' '}
                <strong>Add “…”</strong> to create the first one.
              </span>
            </Banner>
          )}

          {shownErrors?.meals?.general && (
            <ItemError id="event-meals-error" message={shownErrors.meals.general} />
          )}

          {mealSections.map((mealSection) => {
            const mealErrors = shownErrors?.meals?.[mealSection.uid];
            const filledItems = mealSection.items.filter((item) => item.itemId).length;

            // One editable item row (unchanged fields/handlers), grouped
            // below under its Event Menu section. The section determines
            // the item type automatically — there is no per-row type
            // dropdown any more.
            const renderItemRow = (item, sectionDef) => {
              const itemErrors = mealErrors?.items?.[item.uid];
              const base = `${mealSection.uid}-${item.uid}`;
              // Strict section filter by catalogue diet_type, plus the
              // row's current selection when it comes from an older saved
              // event (the selection must never disappear from its
              // dropdown).
              const rowDietType = dietTypeForItemType(sectionDef.type);
              const sectionOptions = optionsByDietType[rowDietType] || [];
              const selectedOption = item.itemId
                ? itemOptions.find((o) => o.value === String(item.itemId))
                : null;
              const rowOptions =
                selectedOption && !sectionOptions.some((o) => o.value === selectedOption.value)
                  ? [...sectionOptions, selectedOption]
                  : sectionOptions;
              // Rapid entry: Enter with the dropdown closed (i.e. right
              // after an item was confirmed in this row) appends a new
              // empty row in this same section — preset with the
              // section's type, so it carries that section's diet_type —
              // and focuses its item dropdown. Enter while the dropdown
              // is open never reaches here (SearchableSelect selects the
              // highlighted option instead). An empty row spawns nothing,
              // and if this section already ends with an empty row that
              // row is focused rather than duplicated.
              const handleEnterForNextRow = () => {
                if (!item.itemId) return;
                const sectionItems = mealSection.items.filter((entry) =>
                  sectionDef.type === 'Common'
                    ? entry.type === 'Common' || !ITEM_TYPES.includes(entry.type)
                    : entry.type === sectionDef.type
                );
                const lastInSection = sectionItems[sectionItems.length - 1];
                if (lastInSection && lastInSection.uid !== item.uid && !lastInSection.itemId) {
                  setPendingItemFocusId(
                    `item-name-${mealSection.uid}-${lastInSection.uid}`
                  );
                  return;
                }
                const newItem = createItemRow(sectionDef.type);
                setMealSections((prev) =>
                  prev.map((s) =>
                    s.uid === mealSection.uid ? { ...s, items: [...s.items, newItem] } : s
                  )
                );
                setPendingItemFocusId(`item-name-${mealSection.uid}-${newItem.uid}`);
              };
              return (
                <ItemGrid
                  key={item.uid}
                  onKeyDown={(e) => {
                    // Insurance for any other input in the row (the item
                    // dropdown handles its own Enter above): Enter here
                    // must never submit the whole event form.
                    if (e.key !== 'Enter' || e.defaultPrevented) return;
                    const target = e.target;
                    if (
                      target &&
                      (target.tagName === 'INPUT' ||
                        target.tagName === 'SELECT' ||
                        target.tagName === 'TEXTAREA')
                    ) {
                      e.preventDefault();
                    }
                  }}
                >
                  <Cell>
                    <CellLabel htmlFor={`item-name-${base}`}>Item *</CellLabel>
                    <SearchableSelect
                      id={`item-name-${base}`}
                      value={item.itemId ? String(item.itemId) : ''}
                      onChange={(value) =>
                        handleItemSelect(mealSection.uid, item.uid, value)
                      }
                      options={rowOptions}
                      placeholder={itemsLoading ? 'Loading event items…' : 'Search event item'}
                      required
                      loading={itemsLoading}
                      loadError={itemsError}
                      onRetry={loadEventItems}
                      filterFn={itemFilterFn}
                      allowCreate
                      onCreateNew={(query) => openAddItem(mealSection.uid, item.uid, query)}
                      onEnterWhenClosed={handleEnterForNextRow}
                      invalid={!!itemErrors?.name}
                      describedBy={itemErrors?.name ? `item-name-error-${base}` : undefined}
                    />
                    <ItemError id={`item-name-error-${base}`} message={itemErrors?.name} />
                  </Cell>

                  <Cell>
                    <RemoveButton
                      type="button"
                      aria-label={`Remove ${item.name || 'item'}`}
                      onClick={() => handleDeleteItem(mealSection.uid, item.uid)}
                    >
                      <FaTimes aria-hidden="true" /> Remove
                    </RemoveButton>
                  </Cell>
                </ItemGrid>
              );
            };

            // Section grouping for display only (state order untouched).
            // Rows are always created inside a section; any legacy row
            // with a missing/unknown type is shown under Common Items
            // (the catch-all) so it can never disappear from the form.
            const itemsByType = Object.fromEntries(
              ITEM_TYPES.map((t) => [
                t,
                mealSection.items.filter((item) =>
                  t === 'Common'
                    ? item.type === 'Common' || !ITEM_TYPES.includes(item.type)
                    : item.type === t
                ),
              ])
            );
            const sectionDef = (key) => EVENT_MENU_SECTIONS.find((s) => s.key === key);
            const centeredStyle = { margin: '0 auto', width: '100%', maxWidth: 640 };
            const renderFormSection = (def, list, opts = {}) => {
              const addLabel = `Add ${def.key === 'common' ? 'Common' : def.label} Item`;
              return (
                <MenuSectionCard
                  key={def.key}
                  style={{
                    borderColor: `${def.color}55`,
                    ...(opts.centered ? centeredStyle : null),
                  }}
                >
                  <MenuSectionTitle $color={def.color}>{def.label}</MenuSectionTitle>
                  {list.length > 0 ? (
                    list.map((item) => renderItemRow(item, def))
                  ) : (
                    <MenuSectionHint>No {def.label} items yet.</MenuSectionHint>
                  )}
                  <GhostButton
                    type="button"
                    style={{ marginTop: '10px' }}
                    aria-label={addLabel}
                    onClick={() =>
                      setMealSections((prev) => addItem(prev, mealSection.uid, def.type))
                    }
                  >
                    <FaPlus aria-hidden="true" /> {addLabel}
                  </GhostButton>
                </MenuSectionCard>
              );
            };

            return (
              <MealSection key={mealSection.uid} id={`meal-${mealSection.uid}`} tabIndex={-1}>
                <MealHeader>
                  <FormGroup className="meal-type">
                    <Label htmlFor={`meal-type-${mealSection.uid}`}>Meal Type *</Label>
                    <SearchableSelect
                      id={`meal-type-${mealSection.uid}`}
                      value={mealSection.mealType}
                      onChange={(value) =>
                        setMealSections((prev) =>
                          updateMeal(prev, mealSection.uid, { mealType: value })
                        )
                      }
                      options={mealTypeOptionsFor(mealSection.mealType)}
                      placeholder="Select Meal Type"
                      filterFn={mealTypeFilterFn}
                      allowCreate
                      onCreateNew={(query) => handleCreateMealType(mealSection.uid, query)}
                      invalid={!!mealErrors?.mealType}
                      describedBy={
                        mealErrors?.mealType ? `meal-type-error-${mealSection.uid}` : undefined
                      }
                      required
                    />
                    <ItemError
                      id={`meal-type-error-${mealSection.uid}`}
                      message={mealErrors?.mealType}
                    />
                  </FormGroup>

                  <FormGroup style={{ flex: '0 0 auto', alignSelf: 'flex-end' }}>
                    <Label htmlFor={`meal-time-hh-${mealSection.uid}`}>Meal Time</Label>
                    {(() => {
                      const raw = String(mealSection.meal_time || '').trim();
                      let hr = '';
                      let min = '';
                      let period = 'AM';
                      const m24 = raw.match(/^(\d{1,2}):(\d{0,2})(?::\d{2})?$/);
                      const m12 = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
                      if (m12) {
                        hr = String(Number(m12[1]));
                        min = m12[2];
                        period = m12[3].toUpperCase();
                      } else if (m24) {
                        const hNum = Number(m24[1]);
                        period = hNum >= 12 ? 'PM' : 'AM';
                        const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
                        hr = m24[1] === '' ? '' : String(h12);
                        min = m24[2];
                      }
                      const serialize = (nextHr, nextMin, nextPeriod) => {
                        const hClean = String(nextHr || '').replace(/\D/g, '');
                        const mClean = String(nextMin || '').replace(/\D/g, '');
                        if (!hClean && !mClean) return '';
                        const hNum = Number(hClean);
                        if (!hClean || hNum < 1 || hNum > 12 || mClean.length !== 2 || Number(mClean) > 59) {
                          return `${hClean}:${mClean}`;
                        }
                        let h24 = hNum % 12;
                        if (nextPeriod === 'PM') h24 += 12;
                        return `${String(h24).padStart(2, '0')}:${mClean}`;
                      };
                      const fieldStyle = {
                        height: 40,
                        padding: '6px 6px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        fontSize: '0.92rem',
                        backgroundColor: '#fff',
                        boxSizing: 'border-box',
                        textAlign: 'center',
                      };
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            id={`meal-time-hh-${mealSection.uid}`}
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            placeholder="HH"
                            value={hr}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                              setMealSections((prev) =>
                                updateMeal(prev, mealSection.uid, {
                                  meal_time: serialize(digits, min, period),
                                })
                              );
                            }}
                            style={{ ...fieldStyle, width: 48 }}
                          />
                          <span style={{ fontWeight: 700, color: '#334155' }}>:</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            placeholder="MM"
                            value={min}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                              setMealSections((prev) =>
                                updateMeal(prev, mealSection.uid, {
                                  meal_time: serialize(hr, digits, period),
                                })
                              );
                            }}
                            onBlur={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                              const padded = digits.length === 1 ? `0${digits}` : digits;
                              setMealSections((prev) =>
                                updateMeal(prev, mealSection.uid, {
                                  meal_time: serialize(hr, padded, period),
                                })
                              );
                            }}
                            style={{ ...fieldStyle, width: 48 }}
                          />
                          <select
                            value={period}
                            onChange={(e) =>
                              setMealSections((prev) =>
                                updateMeal(prev, mealSection.uid, {
                                  meal_time: serialize(hr, min, e.target.value),
                                })
                              )
                            }
                            style={{ ...fieldStyle, width: 64, textAlign: 'left', padding: '6px 8px' }}
                          >
                            <option value="AM">AM</option>
                            <option value="PM">PM</option>
                          </select>
                        </div>
                      );
                    })()}
                  </FormGroup>

                  <DangerButton type="button" onClick={() => handleDeleteMeal(mealSection.uid)}>
                    <FaTrash aria-hidden="true" /> Delete Meal
                  </DangerButton>

                  <ItemCount>
                    {filledItems} of {mealSection.items.length} item
                    {mealSection.items.length === 1 ? '' : 's'} selected
                  </ItemCount>
                </MealHeader>

                {mealErrors?.items?.general && <ItemError message={mealErrors.items.general} />}

                {mealSection.items.length > 0 && (
                  <ItemGridHead aria-hidden="true">
                    <span>Item</span>
                    <span />
                  </ItemGridHead>
                )}

                <MenuRows>
                  {renderFormSection(sectionDef('sweets'), itemsByType['Sweets'], {
                    centered: true,
                  })}
                  <MenuMiddleRow>
                    {renderFormSection(sectionDef('non_veg'), itemsByType['Non-Veg'])}
                    {renderFormSection(sectionDef('veg'), itemsByType['Veg'])}
                  </MenuMiddleRow>
                  {renderFormSection(sectionDef('common'), itemsByType['Common'], {
                    centered: true,
                  })}
                  {renderFormSection(sectionDef('desserts'), itemsByType['Desserts'], {
                    centered: true,
                  })}
                </MenuRows>
              </MealSection>
            );
          })}

          <GhostButton type="button" onClick={() => setMealSections((prev) => addMeal(prev))}>
            <FaPlus aria-hidden="true" /> Add Meal Type
          </GhostButton>
        </Section>

        <Actions style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <SubmitButton type="submit" disabled={submitting || itemsLoading} style={{ height: 44, margin: 0, boxSizing: 'border-box' }}>
            {submitting ? 'Saving…' : isEditMode ? 'Update' : 'Submit'}
          </SubmitButton>
        </Actions>
      </Form>

      {addItemDraft && (
        <ModalBackdrop
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAddItemDraft(null);
          }}
        >
          <ModalPanel
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-event-item-title"
          >
            <ModalTitle id="add-event-item-title">Add a new event item</ModalTitle>
            <Hint style={{ margin: 0 }}>
              This adds the item to the event item list only. Inventory stock is not affected.
            </Hint>

            <FormGroup>
              <Label htmlFor="new-item-name">Item Name *</Label>
              <Input
                id="new-item-name"
                type="text"
                autoFocus
                maxLength={160}
                value={addItemDraft.name}
                onChange={(e) =>
                  setAddItemDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          name: e.target.value,
                          error: '',
                          errors: { ...prev.errors, name: '' },
                        }
                      : prev
                  )
                }
                aria-invalid={addItemDraft.errors.name ? true : undefined}
                aria-describedby={addItemDraft.errors.name ? 'new-item-name-error' : undefined}
              />
              <ItemError id="new-item-name-error" message={addItemDraft.errors.name} />
            </FormGroup>

            {addItemDraft.error && <ItemError id="new-item-error" message={addItemDraft.error} />}

            <ModalActions>
              <GhostButton type="button" onClick={() => setAddItemDraft(null)}>
                Cancel
              </GhostButton>
              <SubmitButton
                type="button"
                onClick={handleSaveNewItem}
                disabled={addItemDraft.saving}
              >
                {addItemDraft.saving ? 'Saving…' : 'Save Item'}
              </SubmitButton>
            </ModalActions>
          </ModalPanel>
        </ModalBackdrop>
      )}

      <ToastContainer />
    </LocalizationProvider>
  );
};

export default AddEvent;
