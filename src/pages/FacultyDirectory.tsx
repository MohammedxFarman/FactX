import {useEffect,useMemo,useState} from 'react';
import {ExternalLink,Mail,Search,Users} from 'lucide-react';
import type {Api} from '../lib/types';
import {EmptyState,Section} from '../ui/Primitives';
import '../assessment-studio.css';

interface FacultyProfile {id:string;department:string;name:string;title:string;email:string;photo_url:string|null;profile_url:string|null}
export default function FacultyDirectory({api}:{api:Api}) {
 const [staff,setStaff]=useState<FacultyProfile[]>([]),[query,setQuery]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let live=true;api<FacultyProfile[]>('/faculty-directory').then(rows=>{if(live)setStaff(rows)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[api]);
 const visible=useMemo(()=>staff.filter(person=>`${person.name} ${person.title} ${person.email}`.toLowerCase().includes(query.toLowerCase())),[staff,query]);
 return <Section title="CSE (AI & ML) faculty" subtitle={`${staff.length} directory profiles · Published department contact details`}>
  <label className="fx-directory-search"><Search size={17}/><input aria-label="Search faculty" placeholder="Search name, title or email" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {error&&<p className="error" role="alert">{error}</p>}
  {visible.length?<div className="fx-directory-grid">{visible.map(person=><article className="fx-directory-card" key={person.id}>
    {person.photo_url?<img src={person.photo_url} alt="" loading="lazy"/>:<span className="fx-directory-avatar"><Users size={24}/></span>}
    <div><h2>{person.name}</h2><p>{person.title||'Faculty'}</p><a href={`mailto:${person.email}`}><Mail size={15}/>{person.email}</a>
    {person.profile_url&&<a href={person.profile_url} target="_blank" rel="noreferrer">Academic profile <ExternalLink size={14}/></a>}</div>
  </article>)}</div>:!error&&<EmptyState title={query?'No faculty match that search':'Faculty directory is empty'}/>}
 </Section>;
}
