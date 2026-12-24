import { API_BASE_URL } from '../utils/apiBase';
import React, { useState } from 'react';
import styled from 'styled-components';
import logo from '../assets/Logo.png';
import backgroundImage from '../assets/Front.jpg';
import { useNavigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import axios from 'axios';
import { setAuthToken } from '../utils/auth';

const PageWrapper = styled.div`
  background-image: url(${backgroundImage});
  background-repeat: no-repeat;
  background-attachment: fixed;
  background-position: center;
  background-size: cover;
  width: 100%;
  height: 100vh; 
`;

const LoginForm = styled.div`
  position: absolute;
  top: 50%;
  left: 20%;
  transform: translate(-50%, -50%);
  background-color: rgba(244, 244, 244, 0.9);
  padding: 60px 30px;
  border-radius: 20px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
  width: 300px;
  max-width: 90%;

  @media (max-width: 768px) {
    left: 50%;
    width: min(420px, 94vw);
    max-width: 94vw;
    padding: 36px 20px;
    box-sizing: border-box;
  }
`;

const FlowerLogo = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 20px;
`;

const LogoImage = styled.img`
  width: 200px;
  height: 100px;
  border-radius: 20px;
  background-color: transparent;
  margin-bottom: 10px;

  @media (max-width: 768px) {
    width: 160px;
    height: 80px;
  }
`;

const FormGroup = styled.div`
  margin-bottom: 15px;
`;

const Input = styled.input`
  width: 100%;
  padding: 10px;
  border: 1px solid #ccc;
  border-radius: 5px;
`;

const SubmitButton = styled.button`
  background-color: #1e620a;
  color: white;
  padding: 10px 20px;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  font-size: 16px;
  margin-left: 33%;

  @media (max-width: 768px) {
    width: 100%;
    margin-left: 0;
    min-height: 48px;
    box-sizing: border-box;
  }
`;

const ErrorMessage = styled.div`
  color: red;
  margin-top: 20px;
  font-size: 18px;
  text-align: center;
`;

function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authMessage] = useState(() => {
    try {
      const message = window.sessionStorage.getItem('authMessage');
      if (message) window.sessionStorage.removeItem('authMessage');
      return message;
    } catch (_) {
      return null;
    }
  });
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      const response = await axios.post(`${API_BASE_URL}/login`, { username, password });
      console.log(response.data);
      if (response.data.token) {
        setAuthToken(response.data.token);
        window.sessionStorage.setItem('role', response.data.role);
        window.sessionStorage.setItem('uname', response.data.uname);
        setTimeout(()=>navigate('/dashboard'),1000);
        toast.success(response.data.message || 'Login successful!'); 
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Invalid username or password';
      toast.error(errorMessage); 
    }
  };

  return (
    <PageWrapper>
      <LoginForm>
        <FlowerLogo>
          <LogoImage src={logo} alt="Logo" />
        </FlowerLogo>
        <form onSubmit={handleSubmit}>
          <FormGroup>
            <Input
              type="text"
              id="username"
              placeholder="USERNAME"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-label="Username"
            />
          </FormGroup>
          <FormGroup>
            <Input
              type="password"
              id="password"
              placeholder="PASSWORD"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-label="Password"
            />
          </FormGroup>
          <SubmitButton type="submit">Sign in</SubmitButton>
        </form>
        {authMessage && <ErrorMessage>{authMessage}</ErrorMessage>}
      </LoginForm>
      <ToastContainer />
    </PageWrapper>
  );
}

export default LoginPage;
