import React, { useRef, useState } from 'react';
import ReactToPrint from 'react-to-print';
import styled from 'styled-components';
import { ItemReport } from './ItemReport';
import { useLocation } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import axios from 'axios';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const Test = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
`;

const ButtonContainer = styled.div`
  display: flex;
  justify-content: center;
  gap: 16px;
  margin: 0 0 16px;
  z-index: 10;
  flex-wrap: wrap;
  width: 100%;
`;

const ReportContainer = styled.div`
  width: 100%;
`;

/* Blue for print / download (view actions), green for sending. */
const PrintButton = styled.button`
  background-color: #0f4c6c;
  border: none;
  color: white;
  padding: 12px 22px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  transition: background-color 0.3s;

  &:hover {
    background-color: #0a3750;
  }
`;

const ExportButton = styled.button`
  background-color: #15803d;
  border: none;
  color: white;
  padding: 12px 22px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  transition: background-color 0.3s;

  &:hover {
    background-color: #166534;
  }
`;

const SendButton = styled.button`
  background-color: #ea580c;
  border: none;
  color: white;
  padding: 12px 22px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  transition: background-color 0.3s;

  &:hover:not(:disabled) {
    background-color: #c2410c;
  }

  &:disabled {
    background-color: #9e9e9e;
    cursor: not-allowed;
  }
`;

const ResidentialButton = styled.button`
  background-color: #6d28d9;
  border: none;
  color: white;
  padding: 12px 22px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  transition: background-color 0.3s;

  &:hover:not(:disabled) {
    background-color: #5b21b6;
  }

  &:disabled {
    background-color: #9e9e9e;
    cursor: not-allowed;
  }
`;

const ModalOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
`;

const Modal = styled.div`
  background: white;
  border-radius: 12px;
  padding: 30px;
  width: 92%;
  max-width: 560px;
  box-sizing: border-box;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
  animation: slideIn 0.2s ease-out;

  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateY(-20px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
`;

const ModalTitle = styled.h2`
  margin: 0 0 10px;
  color: #164863;
  font-size: 24px;
`;

const ModalSubtitle = styled.p`
  margin: 0 0 25px;
  color: #334155;
  font-size: 16px;
`;

const ConfirmBox = styled.div`
  background: #e6f0f5;
  border: 2px solid #164863;
  border-radius: 8px;
  padding: 16px 20px;
  margin-bottom: 25px;

  h3 {
    margin: 0 0 8px;
    font-size: 18px;
    color: #164863;
  }

  p {
    margin: 0;
    font-size: 16px;
    line-height: 1.5;
    color: #172b38;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
`;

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
  font-size: 1rem;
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

const TextArea = styled.textarea`
  width: 100%;
  padding: 12px 14px;
  border: 2px solid #cbd5e1;
  border-radius: 8px;
  font-size: 1rem;
  box-sizing: border-box;
  font-family: inherit;
  resize: vertical;
  min-height: 80px;
  transition: border-color 0.2s, box-shadow 0.2s;

  &:focus {
    outline: none;
    border-color: #164863;
    box-shadow: 0 0 0 3px rgba(22, 72, 99, 0.15);
  }
`;

const AttachmentInfo = styled.div`
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 14px;
  margin-bottom: 25px;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
  overflow: hidden;
  font-size: 16px;
  color: #334155;

  svg {
    color: #164863;
    flex-shrink: 0;
  }
`;

const AttachmentFileName = styled.span`
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const ModalActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 12px;
`;

const CancelButton = styled.button`
  background-color: #e6f0f5;
  border: 2px solid #164863;
  color: #164863;
  padding: 10px 18px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  transition: all 0.2s;

  &:hover {
    background-color: #e2e8f0;
  }
`;

const SendModalButton = styled.button`
  /* Green is for sending. */
  background-color: #2e7d32;
  border: none;
  color: white;
  padding: 10px 18px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  transition: background-color 0.2s;

  &:hover:not(:disabled) {
    background-color: #1b5e20;
  }

  &:disabled {
    background-color: #9e9e9e;
    cursor: not-allowed;
  }
`;

const PrintItemReport = () => {
  const reportRef = useRef();
  const contentRef = useRef(null);
  const location = useLocation();
  const { fromDate, toDate, fromDate1, toDate1, fromDate2, toDate2 } = location.state || {};

  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('RMKStockMate - Item-Wise Period Comparison Report');
  const [message, setMessage] = useState('Please find attached the Item-Wise Period Comparison Report.');
  const [isSending, setIsSending] = useState(false);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [residentialOnly, setResidentialOnly] = useState(false);

  // Get current dates and items from ItemReport via ref
  const getReportData = () => {
    if (reportRef.current && typeof reportRef.current.getCurrentDates === 'function') {
      return reportRef.current.getCurrentDates();
    }
    // Fallback to location state if ref not ready
    return {
      f1: fromDate1,
      t1: toDate1,
      f2: fromDate2,
      t2: toDate2,
      monthlyView: false,
      dailyView: false
    };
  };

  const getSelectedItems = () => {
    if (reportRef.current && typeof reportRef.current.getSelectedItems === 'function') {
      return reportRef.current.getSelectedItems();
    }
    // Fallback to DOM parsing
    if (!reportRef.current) return [];
    const chips = reportRef.current.querySelectorAll('.item-section');
    const items = [];
    chips.forEach(chip => {
      const h2 = chip.querySelector('h2');
      if (h2 && h2.textContent.startsWith('Item: ')) {
        items.push(h2.textContent.replace('Item: ', '').trim());
      }
    });
    return items;
  };

  const handleExport = () => {
    if (!contentRef.current) return;
    const tables = contentRef.current.querySelectorAll('table');
    if (tables.length === 0) {
      toast.warning('There is no report to download yet. Please select at least one item and choose the dates first, then try again.');
      return;
    }
    const wb = XLSX.utils.book_new();
    tables.forEach((table, idx) => {
      const itemTitle = table.closest('.item-section')?.querySelector('h2')?.innerText || `Item_${idx + 1}`;
      let sheetName = itemTitle.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || `Item_${idx + 1}`;
      // Monthly view renders several tables per item - keep sheet names unique
      if (wb.SheetNames.includes(sheetName)) {
        const base = sheetName.slice(0, 27);
        let n = 2;
        while (wb.SheetNames.includes(`${base}_${n}`)) n += 1;
        sheetName = `${base}_${n}`;
      }
      const ws = XLSX.utils.table_to_sheet(table);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    });
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    saveAs(new Blob([wbout], { type: 'application/octet-stream' }), 'Multi_Item_Comparison_Report.xlsx');
  };

  const validateEmail = (email) => {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  };

  const handleSendReport = async () => {
    if (!validateEmail(recipientEmail.trim())) {
      toast.error('Please enter a valid email address, like name@example.com.');
      return;
    }

    const selectedItems = getSelectedItems();
    if (selectedItems.length === 0) {
      toast.error('Please select at least one item first, then send the email.');
      return;
    }

    const reportData = getReportData();
    const { f1, t1, f2, t2, monthlyView, dailyView } = reportData;

    if (!f1 || !t1 || !f2 || !t2) {
      toast.error('Please choose dates for both periods first, then send the email.');
      return;
    }

    // First click only asks for confirmation; the second click sends.
    if (!confirmingSend) {
      setConfirmingSend(true);
      return;
    }

    setIsSending(true);

    try {
      const params = {
        recipientEmail: recipientEmail.trim(),
        subject: subject.trim(),
        message: message.trim(),
        items: selectedItems.join(','),
        fdate1: f1,
        tdate1: t1,
        fdate2: f2,
        tdate2: t2,
        monthly: monthlyView,
        daily: dailyView,
        residentialOnly
      };

      await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/item/send-report`, params);
      toast.success(`The report email was sent to ${recipientEmail.trim()}.`);
      setIsSendModalOpen(false);
      setConfirmingSend(false);
      setRecipientEmail('');
    } catch (error) {
      console.error('Error sending report:', error);
      toast.error('Sorry, the email could not be sent. Please check the email address and try again.');
    } finally {
      setIsSending(false);
    }
  };

  const openSendModal = (isResidential = false) => {
    if (getSelectedItems().length === 0) {
      toast.error('Please select at least one item first, then send the email.');
      return;
    }
    setResidentialOnly(Boolean(isResidential));
    setSubject(
      isResidential
        ? 'RMKStockMate - Residential (Schools) Item-Wise Comparison Report'
        : 'RMKStockMate - Item-Wise Period Comparison Report'
    );
    setMessage(
      isResidential
        ? 'Please find attached the Residential (Schools) Item-Wise Period Comparison Report.'
        : 'Please find attached the Item-Wise Period Comparison Report.'
    );
    setConfirmingSend(false);
    setIsSendModalOpen(true);
  };

  const closeSendModal = () => {
    setIsSendModalOpen(false);
    setConfirmingSend(false);
    setResidentialOnly(false);
    setRecipientEmail('');
    setSubject('RMKStockMate - Item-Wise Period Comparison Report');
    setMessage('Please find attached the Item-Wise Period Comparison Report.');
  };

  const attachmentFileName = (() => {
    const reportData = getReportData();
    const f1 = reportData.f1 || 'period1';
    const t2 = reportData.t2 || 'period2';
    return residentialOnly
      ? `RMKStockMate_residential_item_wise_comparison_${f1}_to_${t2}.pdf`
      : `RMKStockMate_item_wise_comparison_${f1}_to_${t2}.pdf`;
  })();

  return (
    <Test>
      <ButtonContainer>
        <ReactToPrint
          trigger={() => <PrintButton>Print Report</PrintButton>}
          content={() => contentRef.current}
          pageStyle="@page { size: landscape; margin: 10mm; }"
        />
        <ExportButton onClick={handleExport}>Download Excel</ExportButton>
        <SendButton onClick={() => openSendModal(false)} disabled={isSending}>Send Email</SendButton>
        <ResidentialButton onClick={() => openSendModal(true)} disabled={isSending}>Residential mail</ResidentialButton>
      </ButtonContainer>
      <ReportContainer>
        <div ref={contentRef}>
          <ItemReport 
            ref={reportRef} 
            fromDate={fromDate} 
            toDate={toDate}
            fromDate1={fromDate1}
            toDate1={toDate1}
            fromDate2={fromDate2}
            toDate2={toDate2}
          />
        </div>
      </ReportContainer>

      {isSendModalOpen && (
        <ModalOverlay onClick={closeSendModal}>
          <Modal onClick={(e) => e.stopPropagation()}>
            <ModalTitle>Send Item Comparison Report</ModalTitle>
            <ModalSubtitle>
              {confirmingSend
                ? 'Please check the details below, then confirm to send the email.'
                : 'Enter the email address below to send this report.'}
            </ModalSubtitle>

            {confirmingSend ? (
              <ConfirmBox>
                <h3>{residentialOnly ? 'Send Residential Item Comparison Report?' : 'Send this report email?'}</h3>
                <p>
                  To: <strong>{recipientEmail.trim()}</strong>
                  <br />
                  Report: {attachmentFileName}
                  <br />
                  Items: {getSelectedItems().join(', ')}
                </p>
              </ConfirmBox>
            ) : (
              <>
                <FormGroup>
                  <Label htmlFor="recipientEmail">To (Recipient Email) *</Label>
                  <Input
                    id="recipientEmail"
                    type="email"
                    placeholder="name@example.com"
                    value={recipientEmail}
                    onChange={(e) => { setRecipientEmail(e.target.value); setConfirmingSend(false); }}
                    autoFocus
                  />
                </FormGroup>

                <FormGroup>
                  <Label htmlFor="subject">Subject</Label>
                  <Input
                    id="subject"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </FormGroup>

                <FormGroup>
                  <Label htmlFor="message">Message (Optional)</Label>
                  <TextArea
                    id="message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Optional message to include in the email..."
                  />
                </FormGroup>

                <AttachmentInfo>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                    <polyline points="10 9 9 9 8 9"></polyline>
                  </svg>
                  <AttachmentFileName title={attachmentFileName}>{attachmentFileName}</AttachmentFileName>
                </AttachmentInfo>
              </>
            )}

            <ModalActions>
              {confirmingSend ? (
                <>
                  <CancelButton onClick={() => setConfirmingSend(false)} disabled={isSending}>No, Go Back</CancelButton>
                  <SendModalButton onClick={handleSendReport} disabled={isSending}>
                    {isSending ? 'Sending...' : 'Yes, Send Email'}
                  </SendModalButton>
                </>
              ) : (
                <>
                  <CancelButton onClick={closeSendModal} disabled={isSending}>Cancel</CancelButton>
                  <SendModalButton onClick={handleSendReport} disabled={isSending}>
                    Send Email
                  </SendModalButton>
                </>
              )}
            </ModalActions>
          </Modal>
        </ModalOverlay>
      )}

      <ToastContainer position="top-right" autoClose={4000} />
    </Test>
  );
};

export default PrintItemReport;