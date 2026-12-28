export interface GeneralHoliday {
  date: string; // YYYY-MM-DD
  title: string;
  day: string;
  isSundayFestival?: boolean;
  note?: string;
}

export const GENERAL_HOLIDAYS_NOTE =
  '9th January, 2027 (Second Saturday) is a working day in lieu of the Public Holiday declared on 1st January, 2027.';

export const SPECIAL_WORKING_DAYS: Record<string, string> = {
  '2027-01-09':
    'Working day (Second Saturday) in lieu of Public Holiday on 1st January, 2027.',
};

// Complete 2027 General Holidays transcribed from the official college holiday circular
export const GENERAL_HOLIDAYS_2027: GeneralHoliday[] = [
  { date: '2027-01-01', title: 'New Year Day', day: 'Friday', note: '9th Jan (2nd Sat) is working day in lieu' },
  { date: '2027-01-14', title: 'Bhogi', day: 'Thursday' },
  { date: '2027-01-15', title: 'Sankranti', day: 'Friday' },
  { date: '2027-01-26', title: 'Republic Day', day: 'Tuesday' },
  { date: '2027-03-06', title: 'Maha Shivaratri', day: 'Saturday' },
  { date: '2027-03-10', title: 'Eidul Fitr (Ramzan)', day: 'Wednesday' },
  { date: '2027-03-23', title: 'Holi', day: 'Tuesday' },
  { date: '2027-03-26', title: 'Good Friday', day: 'Friday' },
  { date: '2027-04-05', title: "Babu Jagjivan Ram's Birthday", day: 'Monday' },
  { date: '2027-04-07', title: 'Ugadi', day: 'Wednesday' },
  { date: '2027-04-14', title: "Dr. B.R. Ambedkar's Birthday", day: 'Wednesday' },
  { date: '2027-04-15', title: 'Sri Rama Navami', day: 'Thursday' },
  { date: '2027-05-17', title: 'Eidul Azha (Bakrid)', day: 'Monday' },
  { date: '2027-06-16', title: 'Shahadat Imam Hussain (R.A) 10th Moharam', day: 'Wednesday' },
  { date: '2027-08-02', title: 'Bonalu', day: 'Monday' },
  { date: '2027-08-26', title: 'Sri Krishna Astami', day: 'Thursday' },
  { date: '2027-09-04', title: 'Vinayaka Chavithi', day: 'Saturday' },
  { date: '2027-10-02', title: 'Mahatma Gandhi Jayanthi', day: 'Saturday' },
  { date: '2027-10-07', title: 'Saddula Bathukamma (Durgasthami)', day: 'Thursday' },
  { date: '2027-10-09', title: 'Vijaya Dasami / Dushera', day: 'Saturday' },
  { date: '2027-10-29', title: 'Deepavali', day: 'Friday' },
  { date: '2027-12-25', title: 'Christmas', day: 'Saturday' },
  // Sunday festivals occurring during 2027
  { date: '2027-08-15', title: 'Independence Day / Eid Miladun Nabi', day: 'Sunday', isSundayFestival: true },
  { date: '2027-10-10', title: 'Following Day of Vijaya Dasami', day: 'Sunday', isSundayFestival: true },
  { date: '2027-11-14', title: "Kartika Purnima / Guru Nanak's Jayanthi", day: 'Sunday', isSundayFestival: true },
  { date: '2027-12-26', title: 'Following Day of Christmas (Boxing Day)', day: 'Sunday', isSundayFestival: true },
];

export const GENERAL_HOLIDAYS_MAP = new Map(
  GENERAL_HOLIDAYS_2027.map((h) => [h.date, h])
);
