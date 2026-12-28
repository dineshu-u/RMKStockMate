import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import styled from 'styled-components';
import { FaSearch, FaEdit, FaTrash, FaTimes } from 'react-icons/fa';
import { useReactToPrint } from 'react-to-print';
import { FaPrint } from 'react-icons/fa';
import Logo from '../assets/Logo.png';
import { getLicenseStatus, maskValidityInput, validateValidityRange, parseValidityExpiry } from '../utils/vendorLicense';
import { createFuzzyFilter } from '../utils/itemSearch';
import { showUndoToast, TRASH_RESTORED_EVENT } from './UndoToast';

const PrintButton = styled.button`
  align-self: flex-end;
  margin-bottom: 20px;
  padding: 10px 20px;
  font-size: 1rem;
  color: #fff;
  background-color: #164863;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  &:hover {
    background-color: #0d3449;
  }
`;

const PrintHeader = styled.div`
  display: none;
  margin-bottom: 20px;

  .content {
    margin-left: 180px;
  }

  img {
    width: 150px;
    height: auto;
    margin-bottom: 10px;
  }

  h1 {
    font-size: 30px;
  }

  @media print {
    display: block;
  }
`;

const Container = styled.div`
  max-width: 1000px;
  margin: 20px auto;
  padding: 20px;
  background: #ffffff;
  border-radius: 8px;
  box-shadow: 0 0 15px rgba(0, 0, 0, 0.1);
  box-sizing: border-box;

  @media (max-width: 768px) {
    margin: 10px auto;
    padding: 12px;
  }
`;

const Title = styled.h1`
  text-align: center;
  margin-bottom: 20px;
  color: #164863;
`;

const SearchInput = styled.input`
  padding: 10px;
  margin-bottom: 20px;
  width: 100%;
  border: 1px solid #ddd;
  border-radius: 4px;
  transition: border-color 0.3s;

  &:focus {
    border-color: #164863;
    outline: none;
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  margin-top: 20px;
`;

const TableHeader = styled.th`
  padding: 10px;
  background: #f4f4f4;
  border: 1px solid #ddd;
  text-align: left;
`;

const TableData = styled.td`
  padding: 10px;
  border: 1px solid #ddd;
`;

const StatusBadge = styled.span`
  display: inline-block;
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  ${({ $tone }) => {
    switch ($tone) {
      case 'green':
        return 'background: #e6f4ea; color: #1e7e34; border: 1px solid #b7dfc2;';
      case 'amber':
        return 'background: #fff4e5; color: #8a5a00; border: 1px solid #f0d9a8;';
      case 'red':
        return 'background: #fdecea; color: #b3261e; border: 1px solid #f5c6c0;';
      default:
        return 'background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0;';
    }
  }}
`;

const StatusNote = styled.div`
  margin-top: 2px;
  font-size: 0.72rem;
  color: #64748b;
`;

const Legend = styled.div`
  display: flex;
  gap: 16px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 0.78rem;
  color: #475569;
  margin-bottom: 4px;
`;

const FieldError = styled.div`
  margin-top: 5px;
  font-size: 0.8rem;
  color: #b3261e;
`;

const Button = styled.button`
  background-color: #164863;
  color: white;
  border: none;
  padding: 8px 12px;
  cursor: pointer;
  border-radius: 4px;
  transition: background-color 0.3s;
  display: flex;
  align-items: center;

  &:hover {
    background-color: #133b5c;
  }
`;

const ButtonContainer = styled.div`
  display: flex;
  align-items: center;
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
  background: #fff;
  padding: 24px;
  border-radius: 8px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  max-width: 500px;
  width: 90%;
  max-height: 90vh;
  overflow-y: auto;
  box-sizing: border-box;

  @media (max-width: 768px) {
    width: 95vw;
    max-width: 95vw;
    max-height: 90vh;
    padding: 18px 14px;
  }
`;

const ModalHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  border-bottom: 1px solid #eee;
  padding-bottom: 12px;
`;

const ModalTitle = styled.h2`
  margin: 0;
  color: #164863;
`;

const CloseButton = styled.button`
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: #666;
  &:hover {
    color: #164863;
  }
`;

const FormField = styled.div`
  margin-bottom: 15px;
`;

const FormLabel = styled.label`
  display: block;
  margin-bottom: 5px;
  color: #333;
  font-weight: 500;
`;

const FormInput = styled.input`
  width: 100%;
  padding: 10px;
  border: 1px solid #ddd;
  border-radius: 4px;
  transition: border-color 0.3s;
  box-sizing: border-box;

  &:focus {
    border-color: #164863;
    outline: none;
  }
`;

const SubmitButton = styled(Button)`
  width: 100%;
  justify-content: center;
  margin-top: 10px;
`;

const VendorList = () => {
  const [vendors, setVendors] = useState([]);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [currentVendor, setCurrentVendor] = useState({});
  const componentRef = useRef();

  const handlePrint = useReactToPrint({
    content: () => componentRef.current,
  });

  const fetchVendors = useCallback(() => {
    return axios.get(`${API_BASE_URL}/event/vendors`)
      .then(response => {
        setVendors(response.data);
      })
      .catch(error => {
        console.error('Error fetching vendors:', error);
      });
  }, []);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  // Undo (top-right toast) or a restore from Recently Deleted brings
  // the vendor back -- reload so it reappears in the list.
  useEffect(() => {
    const onRestored = (e) => {
      if (e?.detail?.type === 'vendors') fetchVendors();
    };
    window.addEventListener(TRASH_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(TRASH_RESTORED_EVENT, onRestored);
  }, [fetchVendors]);

  const filteredVendors = createFuzzyFilter(vendors, [
    { name: 'name', weight: 0.6 },
    { name: 'address', weight: 0.2 },
    { name: 'license_no', weight: 0.2 },
  ])(searchTerm)
    .slice()
    .sort((a, b) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Compute diff in days for each vendor (null = unparseable → push to bottom)
      const getDiff = (vendor) => {
        const expiry = parseValidityExpiry(vendor.validity);
        if (!expiry) return Infinity;
        return Math.floor((expiry.toDate() - today) / 86400000);
      };

      // Group: 0 = expired, 1 = expiring soon (0-3 days), 2 = valid, 3 = invalid
      const getGroup = (diff) => {
        if (diff === Infinity) return 3;
        if (diff < 0) return 0;
        if (diff <= 3) return 1;
        return 2;
      };

      const diffA = getDiff(a);
      const diffB = getDiff(b);
      const groupA = getGroup(diffA);
      const groupB = getGroup(diffB);

      if (groupA !== groupB) return groupA - groupB;
      // Within each group, sort by ascending diff (soonest / most recently expired first)
      return diffA - diffB;
    });

  const deleteVendor = (id) => {
    const deletedVendor = vendors.find((vendor) => vendor.id === id);
    axios.delete(`${API_BASE_URL}/event/vendors/${id}`)
      .then(() => {
        setVendors((prevVendors) => prevVendors.filter(vendor => vendor.id !== id));
        // Soft delete: offer the 10-second Undo toast (restores the
        // vendor); it settles into Recently Deleted for 30 days.
        showUndoToast({ type: 'vendors', id, label: deletedVendor?.name });
      })
      .catch(error => {
        console.error('Error deleting vendor:', error);
      });
  };

  const handleEditClick = (vendor) => {
    setCurrentVendor(vendor);
    setIsEditModalOpen(true);
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setCurrentVendor(prevState => ({
      ...prevState,
      [name]: value
    }));
  };

  const handleUpdateVendor = (e) => {
    e.preventDefault();
    if (validityError) return; // invalid validity can never be submitted
    axios.put(`${API_BASE_URL}/event/vendors/${currentVendor.id}`, currentVendor)
      .then(() => {
        setVendors(vendors.map(vendor =>
          vendor.id === currentVendor.id ? currentVendor : vendor
        ));
        setIsEditModalOpen(false);
      })
      .catch(error => {
        console.error('Error updating vendor:', error);
      });
  };

  const handleAddClick = () => {
    setCurrentVendor({ name: '', address: '', license_no: '', validity: '' });
    setIsAddModalOpen(true);
  };

  const handleAddChange = (e) => {
    const { name, value } = e.target;
    setCurrentVendor(prevState => ({
      ...prevState,
      [name]: value
    }));
  };

  // Validity field: auto-mask digits into "YYYY-MM-DD to YYYY-MM-DD" while typing.
  const handleValidityChange = (e) => {
    const masked = maskValidityInput(e.target.value);
    setCurrentVendor(prevState => ({
      ...prevState,
      validity: masked
    }));
  };

  const validityError = validateValidityRange(currentVendor.validity);

  const handleAddVendor = (e) => {
    e.preventDefault();
    if (validityError) return; // invalid validity can never be submitted
    axios.post(`${API_BASE_URL}/event/vendors`, currentVendor)
      .then(response => {
        setVendors([...vendors, { ...currentVendor, id: response.data.id }]);
        setIsAddModalOpen(false);
      })
      .catch(error => {
        console.error('Error adding vendor:', error);
      });
  };

  const closeModals = () => {
    setIsEditModalOpen(false);
    setIsAddModalOpen(false);
    setCurrentVendor({});
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const attachmentFileName = `RMKStockMate_vendor_list_${todayStr}.pdf`;
  const vendorScopeLabel = searchTerm.trim()
    ? `Filtered Vendors (${filteredVendors.length} of ${vendors.length})`
    : `All Vendors (${filteredVendors.length})`;

  const openEmailModal = () => {
    setEmailSubject(`RMKStockMate - Vendor Details Report (${todayStr})`);
    setEmailMessage(`Please find attached the Vendor Details Report — ${vendorScopeLabel}.`);
    setEmailModalOpen(true);
  };

  const closeEmailModal = () => {
    setEmailModalOpen(false);
    setRecipientEmail('');
  };

  const handleSendVendorMail = async (e) => {
    e.preventDefault();
    const email = recipientEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid email address, like name@example.com.');
      return;
    }
    setSendingEmail(true);
    try {
      await axios.post(`${API_BASE_URL}/event/vendors/send-report`, {
        recipientEmail: email,
        subject: emailSubject.trim(),
        message: emailMessage.trim(),
        vendors: filteredVendors,
        subtitle: vendorScopeLabel,
      });
      toast.success(`The report email was sent to ${email}.`);
      closeEmailModal();
    } catch {
      toast.error('Sorry, the email could not be sent. Please check the email address and try again.');
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <>
    <ToastContainer position="top-right" autoClose={3000} />
    <div className="no-print" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
      <PrintButton onClick={handlePrint} style={{ position: 'static', margin: 0 }}>
        <FaPrint /> Print
      </PrintButton>
      <button
        type="button"
        onClick={openEmailModal}
        style={{
          backgroundColor: '#1d4ed8',
          color: '#ffffff',
          border: 'none',
          borderRadius: 8,
          padding: '10px 18px',
          fontWeight: 600,
          fontSize: '0.95rem',
          cursor: 'pointer',
        }}
      >
        Send Mail
      </button>
    </div>

    {emailModalOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1400 }}>
        <form onSubmit={handleSendVendorMail} style={{ background: '#fff', padding: 24, borderRadius: 12, width: 'min(500px, 92vw)', maxHeight: 'calc(100vh - 40px)', overflowY: 'auto', overflowX: 'hidden', boxSizing: 'border-box', boxShadow: '0 10px 28px rgba(0,0,0,0.22)' }}>
          <h3 style={{ margin: '0 0 14px', color: '#164863' }}>Send Vendor List Report</h3>
          <>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                  To (Recipient Email) *
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="name@example.com"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  autoFocus
                />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                  Subject
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: 4, color: '#164863', fontSize: '0.9rem' }}>
                  Message (Optional)
                </label>
                <textarea
                  rows={3}
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box', resize: 'vertical' }}
                />
              </div>
              <div style={{ fontSize: '0.82rem', color: '#475569', background: '#f1f5f9', padding: '8px 10px', borderRadius: 6, marginBottom: 14, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                Attachment: <strong>{attachmentFileName}</strong> ({vendorScopeLabel})
              </div>
          </>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              onClick={closeEmailModal}
              disabled={sendingEmail}
              style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingEmail}
              style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
            >
              {sendingEmail ? 'Sending...' : 'Send Email'}
            </button>
          </div>
        </form>
      </div>
    )}
    <Container ref={componentRef}>
    <PrintHeader>
        <div style={{ display: 'flex' }}>
          <img src={Logo} alt="Logo" />
          <div className="content">
            <h1>FOOD MANAGEMENT SYSTEM</h1>
          </div>
        </div>
      </PrintHeader>
      <Title>Vendor List</Title>
      <SearchInput
        type="text"
        placeholder="Search vendors..."
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
      />
      <Button onClick={handleAddClick}>Add Vendor</Button>
      <TableScroll>
      <Table>
        <thead>
          <tr>
            <TableHeader>Name</TableHeader>
            <TableHeader>Address</TableHeader>
            <TableHeader>License No</TableHeader>
            <TableHeader>Validity</TableHeader>
            <TableHeader>Actions</TableHeader>
          </tr>
        </thead>
        <tbody>
          {filteredVendors.map(vendor => {
            const status = getLicenseStatus(vendor.validity);
            return (
              <tr key={vendor.id}>
                <TableData>{vendor.name}</TableData>
                <TableData>{vendor.address}</TableData>
                <TableData>{vendor.license_no}</TableData>
                <TableData>
                  {vendor.validity}
                  <br />
                  <StatusBadge $tone={status.tone}>{status.label}</StatusBadge>
                  {status.note && <StatusNote>{status.note}</StatusNote>}
                </TableData>
                <TableData>
                  <ButtonContainer>
                    <Button onClick={() => handleEditClick(vendor)}>
                      <FaEdit style={{ marginRight: '5px' }} />
                    </Button>
                    <Button onClick={() => deleteVendor(vendor.id)} style={{ marginLeft: '10px' }}>
                      <FaTrash style={{ marginRight: '0px' }} />
                    </Button>
                  </ButtonContainer>
                </TableData>
              </tr>
            );
          })}
        </tbody>
      </Table>
      </TableScroll>

      {isEditModalOpen && (
        <ModalOverlay onClick={closeModals}>
          <Modal onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>Edit Vendor</ModalTitle>
              <CloseButton onClick={closeModals}><FaTimes /></CloseButton>
            </ModalHeader>
            <form onSubmit={handleUpdateVendor}>
              <FormField>
                <FormLabel>Name:</FormLabel>
                <FormInput
                  type="text"
                  name="name"
                  value={currentVendor.name || ''}
                  onChange={handleEditChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>Address:</FormLabel>
                <FormInput
                  type="text"
                  name="address"
                  value={currentVendor.address || ''}
                  onChange={handleEditChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>License No:</FormLabel>
                <FormInput
                  type="text"
                  name="license_no"
                  value={currentVendor.license_no || ''}
                  onChange={handleEditChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>Validity:</FormLabel>
                <FormInput
                  type="text"
                  name="validity"
                  value={currentVendor.validity || ''}
                  onChange={handleValidityChange}
                  placeholder="YYYY-MM-DD to YYYY-MM-DD"
                  required
                  aria-invalid={Boolean(validityError)}
                />
                {validityError && <FieldError role="alert">{validityError}</FieldError>}
              </FormField>
              <SubmitButton type="submit">Update Vendor</SubmitButton>
            </form>
          </Modal>
        </ModalOverlay>
      )}

      {isAddModalOpen && (
        <ModalOverlay onClick={closeModals}>
          <Modal onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>Add Vendor</ModalTitle>
              <CloseButton onClick={closeModals}><FaTimes /></CloseButton>
            </ModalHeader>
            <form onSubmit={handleAddVendor}>
              <FormField>
                <FormLabel>Name:</FormLabel>
                <FormInput
                  type="text"
                  name="name"
                  value={currentVendor.name || ''}
                  onChange={handleAddChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>Address:</FormLabel>
                <FormInput
                  type="text"
                  name="address"
                  value={currentVendor.address || ''}
                  onChange={handleAddChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>License No :</FormLabel>
                <FormInput
                  type="text"
                  name="license_no"
                  value={currentVendor.license_no || ''}
                  onChange={handleAddChange}
                  required
                />
              </FormField>
              <FormField>
                <FormLabel>Validity:</FormLabel>
                <FormInput
                  type="text"
                  name="validity"
                  value={currentVendor.validity || ''}
                  onChange={handleValidityChange}
                  placeholder="YYYY-MM-DD to YYYY-MM-DD"
                  required
                  aria-invalid={Boolean(validityError)}
                />
                {validityError && <FieldError role="alert">{validityError}</FieldError>}
              </FormField>
              <SubmitButton type="submit">Add Vendor</SubmitButton>
            </form>
          </Modal>
        </ModalOverlay>
      )}
    </Container>
    </>
  );
};

export default VendorList;