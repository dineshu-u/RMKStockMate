import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import Axios from 'axios';
import { searchItems } from '../utils/itemSearch';

const Container = styled.div`
  h1 {
    color: #164863;
    text-align: center;
  }

  @media (max-width: 768px) {
    h1 {
      font-size: 1.5rem;
    }
  }
`;

const SearchContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 20px 0;

  .search-input {
    padding: 10px;
    border: 1px solid #164863;
    border-radius: 4px;
    font-size: 16px;
    width: 300px;
    box-sizing: border-box;
    margin-right: 10px;
    outline: none;
    transition: border-color 0.3s, box-shadow 0.3s;
    background-color: #f4f4f4;

    &::placeholder {
      color: #888;
    }

    &:focus {
      border-color: #4caf50;
      box-shadow: 0 0 8px rgba(76, 175, 80, 0.3);
    }
  }

  .search-button {
    padding: 10px 20px;
    border: none;
    border-radius: 4px;
    background-color: #4caf50;
    color: white;
    font-size: 16px;
    cursor: pointer;
    transition: background-color 0.3s, transform 0.2s;

    &:hover {
      background-color: #45a049;
    }

    &:active {
      transform: scale(0.98);
    }
  }

  @media (max-width: 768px) {
    flex-wrap: wrap;
    gap: 10px;

    .search-input {
      flex: 1 1 100%;
      width: auto;
      min-width: 0;
      margin-right: 0;
    }

    .search-button {
      flex: 1 1 100%;
      min-height: 44px;
    }
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
`;

const TableHeader = styled.table`
  width: 100%;
  border-collapse: collapse;
  margin-top: 30px;
  font-family: Arial, sans-serif;

  th {
    background-color: #164863;
    color: white;
    font-size: 16px;
    font-weight: bold;
    padding: 10px;
    border: 1px solid #ddd;
    text-align: center;
    width: 200px;
  }

  td {
    padding: 10px;
    border: 1px solid #ddd;
    text-align: center;
    font-size: 16px;
  }

  tbody tr:nth-child(even) {
    background-color: #f4f4f4;
  }
`;

function AvailableStock() {
  const [curr, setCurr] = useState([]);
  const [filteredCurr, setFilteredCurr] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    Axios.get(`${API_BASE_URL}/stocks/availablestock`)
      .then(res => {
        setCurr(res.data.data); 
        setFilteredCurr(res.data.data); 
        console.log(res.data);
      })
      .catch(err => console.error("Error fetching stock data:", err));
  }, []);

  const handleSearch = (e) => {
    const searchValue = e.target.value;
    setSearchTerm(searchValue);
    const filteredData = searchItems(curr, searchValue);
    
    setFilteredCurr(filteredData);
  };

  const formatNumber = (number) => {
    return Number(number).toFixed(2);
  };

  return (
    <Container>
      <h1>AVAILABLE STOCK</h1>
      <SearchContainer>
        <input
          type="text"
          className="search-input"
          placeholder="Enter item name / Category name"
          value={searchTerm}
          onChange={handleSearch} 
        />
        <button className="search-button" onClick={() => handleSearch({ target: { value: searchTerm } })}>Search</button>
      </SearchContainer>
      <TableScroll>
      <TableHeader>
        <thead>
          <tr>
            <th>ITEM</th>
            <th>CATEGORY</th>
            <th>QUANTITY</th>
          </tr>
        </thead>
        <tbody>
          {filteredCurr.length > 0 ? filteredCurr.map((item, index) => (
            <tr key={index}>
              <td>{item.itemName}</td>
              <td>{item.category}</td>
              <td>{formatNumber(item.quantity)}</td>
            </tr>
          )) : (
            <tr>
              <td colSpan="3">No data available</td>
            </tr>
          )}
        </tbody>
      </TableHeader>
      </TableScroll>
    </Container>
  );
}

export default AvailableStock;
