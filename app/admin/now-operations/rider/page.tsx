import TripDesk from '../zone/trip-desk';import {loadTrips} from '../zone/trip-data';
export default async function Page(){return <TripDesk {...await loadTrips(true)} rider/>}
