import React from 'react';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';

export default function AppDatePicker({
  value,
  onChange,
  format = 'DD-MM-YYYY',
  size = 'small',
  fullWidth = false,
  required = false,
  disabled = false,
  placeholder,
  label,
  slotProps = {},
  ...rest
}) {
  const parsedValue = value
    ? dayjs.isDayjs(value)
      ? value
      : dayjs(String(value).slice(0, 10))
    : null;

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <DatePicker
        views={['year', 'month', 'day']}
        openTo="day"
        format={format}
        value={parsedValue && parsedValue.isValid() ? parsedValue : null}
        onChange={onChange}
        disabled={disabled}
        label={label}
        slotProps={{
          ...slotProps,
          actionBar: {
            actions: ['today', 'clear'],
            ...(slotProps.actionBar || {}),
          },
          textField: {
            size,
            fullWidth,
            required,
            ...(placeholder ? { placeholder } : {}),
            ...(slotProps.textField || {}),
          },
        }}
        {...rest}
      />
    </LocalizationProvider>
  );
}
