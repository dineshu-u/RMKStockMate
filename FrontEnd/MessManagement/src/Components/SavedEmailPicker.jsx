import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { toast } from 'react-toastify';
import { createFuzzyFilter } from '../utils/itemSearch';

// Searchable saved-recipient picker used by every report's email modal
// (Item-wise, Monthly, Category, Comparison, Attendance, ...).
// Props:
//   id            input id (default 'recipientEmail')
//   value         current recipient email string
//   onChange      (value: string) => void — called on every keystroke/pick
//   scopeCategory 'residential' (prioritizes residential+all saved emails and
//                   saves new ones as residential) or 'general' (default)

const FormGroup = styled.div`
  margin-bottom: 20px;
`;

const Label = styled.label`
  display: block;
  margin-bottom: 8px;
  font-weight: 600;
  color: #172b38;
  font-size: 16px;
`;

const Input = styled.input`
  width: 100%;
  padding: 12px 14px;
  border: 2px solid #cbd5e1;
  border-radius: 8px;
  font-size: 16px;
  box-sizing: border-box;
  transition: border-color 0.2s, box-shadow 0.2s;

  &:focus {
    outline: none;
    border-color: #164863;
    box-shadow: 0 0 0 3px rgba(22, 72, 99, 0.15);
  }

  &::placeholder {
    color: #64748b;
  }
`;

const EmailPickerWrapper = styled.div`
  position: relative;
  width: 100%;
`;

const EmailDropdown = styled.ul`
  position: absolute;
  z-index: 20;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  margin: 0;
  padding: 4px;
  list-style: none;
  background: #ffffff;
  border: 2px solid #164863;
  border-radius: 8px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  max-height: 260px;
  overflow-y: auto;
  box-sizing: border-box;
`;

const EmailOptionRow = styled.li`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  background: ${(props) => (props.$active ? '#d0e8f0' : 'transparent')};

  &:hover {
    background: #e6f0f5;
  }
`;

const EmailOptionMain = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;

  .email-label {
    font-size: 16px;
    font-weight: 600;
    color: #164863;
    overflow-wrap: anywhere;
  }

  .email-sub {
    font-size: 15px;
    color: #334155;
    overflow-wrap: anywhere;
  }
`;

const EmailDeleteButton = styled.button`
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #b42318;
  font-size: 20px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;

  &:hover {
    background: #fee4e2;
  }
`;

const EmailHintRow = styled.li`
  padding: 10px 12px;
  font-size: 15px;
  color: #475569;
`;

const EmailSaveRow = styled.li`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-top: 2px solid #e6f0f5;
  background: #f8fafc;
`;

const SaveEmailButton = styled.button`
  background: #2e7d32;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  overflow-wrap: anywhere;

  &:hover:not(:disabled) {
    background: #1b5e20;
  }

  &:disabled {
    background: #9e9e9e;
    cursor: not-allowed;
  }
`;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SavedEmailPicker({
  id = 'recipientEmail',
  value = '',
  onChange,
  scopeCategory = 'general',
  placeholder = 'name@example.com or search saved emails...',
}) {
  const [savedEmails, setSavedEmails] = useState([]);
  const [emailDropdownOpen, setEmailDropdownOpen] = useState(false);
  const [highlightedEmailIndex, setHighlightedEmailIndex] = useState(0);
  const [newEmailLabel, setNewEmailLabel] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);

  const isResidential = scopeCategory === 'residential';
  const trimmedValue = (value || '').trim();
  const emailQuery = trimmedValue.toLowerCase();

  const fetchSavedEmails = async () => {
    try {
      // Same shared saved-emails table for normal and Residential mail:
      // always show every saved email equally (no category prioritisation).
      const url = `${import.meta.env.VITE_RMK_MESS_URL}/emails`;
      const res = await axios.get(url);
      const list = Array.isArray(res.data) ? res.data : res.data?.emails || res.data?.data || [];
      setSavedEmails(Array.isArray(list) ? list : []);
    } catch (error) {
      console.error('Error fetching saved emails:', error);
      setSavedEmails([]);
    }
  };

  // The picker mounts only while the email modal is open, so fetch on mount.
  useEffect(() => {
    fetchSavedEmails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fuzzy matching (typo-tolerant) over label + email via the shared helper.
  const savedEmailFilter = useMemo(
    () =>
      createFuzzyFilter(savedEmails, [
        { name: 'label', weight: 0.7 },
        { name: 'email', weight: 0.3 },
      ]),
    [savedEmails]
  );
  const matchingSavedEmails = emailQuery ? savedEmailFilter(emailQuery) : savedEmails;
  const isSavedEmail = savedEmails.some(
    (entry) => entry.email.toLowerCase() === emailQuery
  );
  const canSaveTypedEmail = EMAIL_RE.test(trimmedValue) && !isSavedEmail;

  const pickSavedEmail = (entry) => {
    onChange(entry.email);
    setEmailDropdownOpen(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matchingSavedEmails.length) return;
      event.preventDefault();
      setEmailDropdownOpen(true);
      setHighlightedEmailIndex((prev) => {
        const next = event.key === 'ArrowDown' ? prev + 1 : prev - 1;
        return (next + matchingSavedEmails.length) % matchingSavedEmails.length;
      });
      return;
    }
    if (event.key === 'Enter' && emailDropdownOpen && matchingSavedEmails.length) {
      event.preventDefault();
      const entry =
        matchingSavedEmails[Math.min(highlightedEmailIndex, matchingSavedEmails.length - 1)];
      if (entry) pickSavedEmail(entry);
      return;
    }
    if (event.key === 'Escape') {
      setEmailDropdownOpen(false);
    }
  };

  const handleSaveTypedEmail = async () => {
    const email = trimmedValue;
    if (!EMAIL_RE.test(email) || isSavingEmail) return;
    setIsSavingEmail(true);
    try {
      const res = await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/emails`, {
        email,
        label: newEmailLabel.trim(),
        category: scopeCategory,
      });
      const saved =
        res.data?.email && typeof res.data.email === 'object' ? res.data.email : res.data;
      if (saved && saved.email) {
        setSavedEmails((prev) => [...prev, saved]);
      } else {
        fetchSavedEmails();
      }
      setNewEmailLabel('');
      toast.success('Email saved for future use.');
    } catch (error) {
      console.error('Error saving email:', error);
      toast.error(
        error.response?.data?.message ||
          'Sorry, this email could not be saved. Please try again.'
      );
    } finally {
      setIsSavingEmail(false);
    }
  };

  const handleDeleteSavedEmail = async (entry, event) => {
    event.stopPropagation();
    const display = entry.label ? `${entry.label} (${entry.email})` : entry.email;
    if (!window.confirm(`Remove saved email "${display}"?`)) return;
    try {
      await axios.delete(`${import.meta.env.VITE_RMK_MESS_URL}/emails/${entry.id}`);
      setSavedEmails((prev) => prev.filter((saved) => saved.id !== entry.id));
      toast.success('Saved email removed.');
    } catch (error) {
      console.error('Error deleting saved email:', error);
      toast.error(
        error.response?.data?.message ||
          'Sorry, this saved email could not be removed. Please try again.'
      );
    }
  };

  return (
    <FormGroup>
      <Label htmlFor={id}>To (Recipient Email) *</Label>
      <EmailPickerWrapper
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setEmailDropdownOpen(false);
          }
        }}
      >
        <Input
          id={id}
          type="email"
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setEmailDropdownOpen(true);
            setHighlightedEmailIndex(0);
          }}
          onFocus={() => {
            setEmailDropdownOpen(true);
            setHighlightedEmailIndex(0);
          }}
          onKeyDown={handleKeyDown}
          autoFocus
        />
        {emailDropdownOpen && (
          <EmailDropdown role="listbox" aria-label="Saved email addresses">
            {matchingSavedEmails.length === 0 && !canSaveTypedEmail && (
              <EmailHintRow>
                {savedEmails.length
                  ? 'No saved emails match your search.'
                  : 'No saved emails yet — type an email and save it for next time.'}
              </EmailHintRow>
            )}
            {matchingSavedEmails.map((entry, index) => (
              <EmailOptionRow
                key={entry.id || entry.email}
                $active={index === highlightedEmailIndex}
                role="option"
                aria-selected={index === highlightedEmailIndex}
                onMouseEnter={() => setHighlightedEmailIndex(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickSavedEmail(entry)}
              >
                <EmailOptionMain>
                  <span className="email-label">{entry.label || entry.email}</span>
                  {entry.label && <span className="email-sub">{entry.email}</span>}
                  {entry.category && entry.category !== 'all' && (
                    <span className="email-sub">{entry.category}</span>
                  )}
                </EmailOptionMain>
                <EmailDeleteButton
                  type="button"
                  aria-label={`Remove saved email ${entry.email}`}
                  title="Remove saved email"
                  onClick={(e) => handleDeleteSavedEmail(entry, e)}
                >
                  ×
                </EmailDeleteButton>
              </EmailOptionRow>
            ))}
            {canSaveTypedEmail && (
              <EmailSaveRow>
                <Input
                  type="text"
                  placeholder="Label (optional, e.g. Office)"
                  aria-label="Label for saved email"
                  value={newEmailLabel}
                  onChange={(e) => setNewEmailLabel(e.target.value)}
                  style={{ padding: '8px 10px', fontSize: '15px' }}
                />
                <SaveEmailButton
                  type="button"
                  onClick={handleSaveTypedEmail}
                  disabled={isSavingEmail}
                >
                  {isSavingEmail ? 'Saving...' : `+ Save ${trimmedValue} for future use`}
                </SaveEmailButton>
              </EmailSaveRow>
            )}
          </EmailDropdown>
        )}
      </EmailPickerWrapper>
    </FormGroup>
  );
}

export default SavedEmailPicker;
