import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom'
import Layout from './Layout'
import Home from './pages/Home'
import Login from './pages/Login'
import Detail from './pages/Detail'
import Search from './pages/Search'
import Chat from './pages/Chat'
import Concerts from './pages/Concerts'
import Artists from './pages/Artists'
import Venues from './pages/Venues'
import ArtistDetail from './pages/ArtistDetail'
import VenueDetail from './pages/VenueDetail'
import ConcertForm from './pages/ConcertForm'
import ArtistForm from './pages/ArtistForm'
import VenueForm from './pages/VenueForm'
import Settings from './pages/Settings'
import UserProfile from './pages/UserProfile'
import Bookings from './pages/Bookings'
import { AuthProvider } from './AuthContext'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/search" element={<Search />} />
            <Route path="/concerts" element={<Concerts />} />
            <Route path="/concerts/new" element={<ConcertForm />} />
            <Route path="/concerts/:id" element={<Detail />} />
            <Route path="/concerts/:id/edit" element={<ConcertForm />} />
            <Route path="/artists" element={<Artists />} />
            <Route path="/artists/new" element={<ArtistForm />} />
            <Route path="/artists/:id" element={<ArtistDetail />} />
            <Route path="/artists/:id/edit" element={<ArtistForm />} />
            <Route path="/venues" element={<Venues />} />
            <Route path="/venues/new" element={<VenueForm />} />
            <Route path="/venues/:id" element={<VenueDetail />} />
            <Route path="/venues/:id/edit" element={<VenueForm />} />
            <Route path="/settings" element={<Settings />} />
            {/* Old address of the settings page */}
            <Route path="/me" element={<Navigate to="/settings" replace />} />
            <Route path="/users/:id" element={<UserProfile />} />
            <Route path="/bookings" element={<Bookings />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/chat/:id" element={<Chat />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}