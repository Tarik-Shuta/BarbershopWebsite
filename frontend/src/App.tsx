import { lazy } from 'react'
import {Routes,Route,Link} from 'react-router-dom'
import './App.css'

import Home from './pages/Home.tsx'
import Layout from "./components/Layout.tsx";

// Pages other than Home load on demand; Layout shows PageLoader meanwhile.
const BookAppointment = lazy(() => import('./pages/BookAppointment.tsx'))
const Account = lazy(() => import('./pages/Account.tsx'))
const Profile = lazy(() => import('./pages/Profile.tsx'))
const BarberDashboard = lazy(() => import('./pages/BarberDashboard.tsx'))

function App() {
  return (
    <>
        <Routes>
            <Route path="/" element={<Layout/>}>

            <Route index element={<Home />}></Route>
            <Route path="book" element={<BookAppointment />} />
            <Route path="account" element={<Account />} />
            <Route path="profile" element={<Profile />} />
            <Route path="barber" element={<BarberDashboard />} />
            <Route path="*" element={<section className="flex min-h-[calc(100svh-5rem)] items-center justify-center bg-[#071c33] px-5 py-16 text-center text-white">
                <div>
                    <p className="text-sm font-semibold tracking-[0.3em] text-cyan-300">404</p>
                    <h1 className="mt-3 text-3xl font-semibold">Stranica nije pronađena</h1>
                    <p className="mt-3 text-white/65">Tražena stranica ne postoji.</p>
                    <Link to="/" className="mt-7 inline-flex rounded-full bg-cyan-400 px-6 py-3 text-sm font-semibold text-[#071c33] transition-colors hover:bg-cyan-300">
                        Nazad na početnu
                    </Link>
                </div>
            </section>} />

            </Route>
            </Routes>



    </>
  )
}

export default App
