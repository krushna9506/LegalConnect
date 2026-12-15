import React, { useState } from 'react';
import {
  Scale, Lock, Mail, User as UserIcon, Phone, Building2, Briefcase,
  ShieldCheck, ArrowRight, Eye, EyeOff, CheckCircle2, MapPin
} from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import type { User } from '../services/api';

interface AuthPageProps {
  onAuthSuccess: (user: User, token: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({ onAuthSuccess }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [showPassword, setShowPassword] = useState(false);

  // Login State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<'customer' | 'lawyer'>('customer');
  const [practiceType, setPracticeType] = useState<'independent' | 'firm'>('independent');
  const [firmAction, setFirmAction] = useState<'join' | 'create'>('join');
  const [firmCode, setFirmCode] = useState('');
  const [firmName, setFirmName] = useState('');
  const [firmRegNo, setFirmRegNo] = useState('');
  const [firmAddress, setFirmAddress] = useState('');
  const [barReg, setBarReg] = useState('');
  const [stateBarCouncil, setStateBarCouncil] = useState('Bar Council of Maharashtra & Goa');
  const [location, setLocation] = useState('Mumbai, Maharashtra');
  const [fee, setFee] = useState('1500');
  const [experienceYears, setExperienceYears] = useState('5');
  const [specializationsText, setSpecializationsText] = useState('Corporate Law, Civil Litigation');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!loginEmail.trim() || !loginPassword) {
      setErrorMsg('Please enter both email and password.');
      return;
    }
    setIsLoading(true);
    try {
      const res = await api.login({ email: loginEmail.trim(), password: loginPassword });
      if (res.token && res.user) {
        setAuthToken(res.token);
        onAuthSuccess(res.user, res.token);
      } else {
        setErrorMsg(res.error || 'Invalid email or password.');
      }
    } catch {
      setErrorMsg('Unable to reach authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (role === 'lawyer' && practiceType === 'firm') {
      if (firmAction === 'join' && !firmCode.trim()) {
        setErrorMsg('Please enter your Law Firm invite code.');
        return;
      }
      if (firmAction === 'create' && !firmName.trim()) {
        setErrorMsg('Please enter your Law Firm name.');
        return;
      }
    }

    setIsLoading(true);
    try {
      const payload: any = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        practice_type: role === 'lawyer' ? practiceType : null
      };

      if (role === 'lawyer') {
        payload.bar_registration = barReg.trim();
        payload.state_bar_council = stateBarCouncil.trim();
        payload.location = location.trim();
        payload.fee = Number(fee) || 1200;
        payload.experience_years = Number(experienceYears) || 3;
        payload.specializations = specializationsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        if (practiceType === 'firm') {
          if (firmAction === 'join') {
            payload.firm_code = firmCode.trim();
          } else {
            payload.firm_name = firmName.trim();
            payload.firm_reg_no = firmRegNo.trim();
            payload.firm_address = firmAddress.trim();
          }
        }
      }

      const res = await api.register(payload);
      if (res.token && res.user) {
        setAuthToken(res.token);
        onAuthSuccess(res.user, res.token);
      } else {
        setErrorMsg(res.error || 'Registration failed.');
      }
    } catch {
      setErrorMsg('Network error during registration.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[44%] bg-[#111827] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg">
              <Scale className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">
                Legal<span className="text-blue-500">Connect</span>
              </span>
              <span className="block text-[11px] text-gray-400">Simple Legal Help &amp; Case Workspace</span>
            </div>
          </div>

          <div className="mt-12 space-y-5">
            <h1 className="text-3xl font-bold leading-tight text-white">
              Get Trusted Legal Help &amp; Manage Cases Easily
            </h1>
            <p className="text-sm text-gray-400 leading-relaxed">
              Connect with verified lawyers and law firms in one place—with private chat, voice and video calls, file sharing, consumer complaints, and step-by-step case updates.
            </p>
          </div>

          <div className="mt-10 space-y-4">
            {[
              {
                title: 'For Clients',
                desc: 'Book calls with approved lawyers, file consumer complaints, share documents safely, and track every step.'
              },
              {
                title: 'For Solo Lawyers',
                desc: 'Set your available time slots, manage your clients, and run video or phone consultations.'
              },
              {
                title: 'For Law Firms',
                desc: 'Create your firm or join with an invite code to share cases, team tasks, group chat, and files.'
              }
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3 p-3.5 rounded-xl bg-gray-800/50 border border-gray-800">
                <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">{item.title}</div>
                  <div className="text-[11px] text-gray-400 mt-0.5">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-800 text-[11px] text-gray-500 flex items-center justify-between">
          <span>Private Messaging · Saved Safely</span>
          <span>Verified Lawyers Only</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 overflow-y-auto">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
          {/* Mode Switcher */}
          <div className="flex border-b border-gray-200">
            <button
              type="button"
              onClick={() => { setMode('login'); setErrorMsg(''); }}
              className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'login' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setErrorMsg(''); }}
              className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'signup' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              Create Account
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Sign in to LegalConnect</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Enter your registered email and password to access your workspace.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full text-xs pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full text-xs pl-9 pr-9 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{isLoading ? 'Authenticating...' : 'Sign In'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              {/* Seeded Test Credentials Reference (standard email/password login, no bypass) */}
              <div className="mt-4 p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-[11px] text-gray-600 space-y-1.5">
                <div className="font-bold text-gray-800">Seeded Accounts (Password: <code className="bg-white px-1.5 py-0.5 rounded border border-gray-200">Legal@2026</code>)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  <div><strong>Client:</strong> vikram@example.com</div>
                  <div><strong>Firm Partner:</strong> rajesh.sharma@legalconnect.com</div>
                  <div><strong>Firm Associate:</strong> sneha.kulkarni@apexjuris.com</div>
                  <div><strong>Independent:</strong> priya.deshmukh@legalconnect.com</div>
                  <div><strong>Admin:</strong> admin@legalconnect.com</div>
                </div>
              </div>
            </form>
          ) : (
            /* SIGN UP FORM */
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Create your LegalConnect account</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Sign up as a Client, Solo Lawyer, or Law Firm member.
                </p>
              </div>

              {/* Account Role */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRole('customer')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    role === 'customer' ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <UserIcon className="w-4 h-4 text-blue-600 mb-1" />
                  <div className="text-xs font-bold text-gray-900">Client</div>
                  <div className="text-[10px] text-gray-500">Get legal help &amp; track cases</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('lawyer')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    role === 'lawyer' ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <Briefcase className="w-4 h-4 text-blue-600 mb-1" />
                  <div className="text-xs font-bold text-gray-900">Lawyer / Law Firm</div>
                  <div className="text-[10px] text-gray-500">Solo or Law Firm practice</div>
                </button>
              </div>

              {/* Basic Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={role === 'lawyer' ? 'Adv. Rohan Mehta' : 'Ananya Kapoor'}
                    className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Phone Number</label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 00000"
                      className="w-full text-xs pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@domain.com"
                  className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Lawyer-specific fields */}
              {role === 'lawyer' && (
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                  <div className="text-[11px] font-bold text-gray-800 uppercase tracking-wider">
                    Practice Type &amp; Bar Details
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPracticeType('independent')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        practiceType === 'independent' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Solo Lawyer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPracticeType('firm')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        practiceType === 'firm' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Law Firm</span>
                    </button>
                  </div>

                  {practiceType === 'firm' && (
                    <div className="p-3 bg-white rounded-lg border border-blue-200 space-y-2.5">
                      <div className="flex gap-2 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setFirmAction('join')}
                          className={`flex-1 py-1.5 rounded border cursor-pointer ${
                            firmAction === 'join' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'border-gray-200 text-gray-600'
                          }`}
                        >
                          Join Existing Firm
                        </button>
                        <button
                          type="button"
                          onClick={() => setFirmAction('create')}
                          className={`flex-1 py-1.5 rounded border cursor-pointer ${
                            firmAction === 'create' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'border-gray-200 text-gray-600'
                          }`}
                        >
                          Register New Firm
                        </button>
                      </div>

                      {firmAction === 'join' ? (
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Firm Invite Code * <span className="text-gray-400 font-normal">(e.g. APEX-2026)</span>
                          </label>
                          <input
                            type="text"
                            value={firmCode}
                            onChange={(e) => setFirmCode(e.target.value)}
                            placeholder="APEX-2026"
                            className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg font-mono uppercase"
                          />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={firmName}
                            onChange={(e) => setFirmName(e.target.value)}
                            placeholder="Law Firm Name (e.g. LexCorp Partners LLP) *"
                            className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={firmRegNo}
                              onChange={(e) => setFirmRegNo(e.target.value)}
                              placeholder="LLP Reg # (optional)"
                              className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg"
                            />
                            <input
                              type="text"
                              value={firmAddress}
                              onChange={(e) => setFirmAddress(e.target.value)}
                              placeholder="Office City / Address"
                              className="w-full text-xs px-3 py-2 border border-gray-300 rounded-lg"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">Bar Reg # *</label>
                      <input
                        type="text"
                        required
                        value={barReg}
                        onChange={(e) => setBarReg(e.target.value)}
                        placeholder="MAH/2026/1142"
                        className="w-full text-xs px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">Fee (₹ / Session)</label>
                      <input
                        type="number"
                        min={100}
                        value={fee}
                        onChange={(e) => setFee(e.target.value)}
                        className="w-full text-xs px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">City &amp; State</label>
                      <div className="relative">
                        <MapPin className="w-3 h-3 text-gray-400 absolute left-2.5 top-2.5" />
                        <input
                          type="text"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          className="w-full text-xs pl-7 pr-2.5 py-2 border border-gray-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">Experience (Yrs)</label>
                      <input
                        type="number"
                        min={0}
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        className="w-full text-xs px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">Specializations (comma separated)</label>
                    <input
                      type="text"
                      value={specializationsText}
                      onChange={(e) => setSpecializationsText(e.target.value)}
                      className="w-full text-xs px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{isLoading ? 'Creating Account...' : 'Create Account'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
