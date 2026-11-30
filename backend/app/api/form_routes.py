"""Formularios publicos de disponibilidad para proyectos."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import (AssignmentForm, AssignmentQuestion, AssignmentResponse,
                        Person, Position, Project, Song, SongAssignment, now)
from app.api.deps import User, check_csrf, owner_project, require_user
from app.core.security import new_token, token_fingerprint

router = APIRouter()


def _aware(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _close_at(value):
    if value in (None, ''):
        return None
    if not isinstance(value, str):
        raise HTTPException(422, 'La fecha de cierre no es válida.')
    try:
        result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        raise HTTPException(422, 'La fecha de cierre no es válida.')
    return _aware(result)


def _questions(payload):
    raw = payload.get('questions') or []
    if not isinstance(raw, list) or not raw:
        raise HTTPException(422, 'Agrega al menos una pieza al formulario.')
    out = []
    for index, item in enumerate(raw):
        if not isinstance(item, dict):
            raise HTTPException(422, 'Una pregunta no es válida.')
        piece = str(item.get('piece_name') or '').strip()
        options = item.get('options') or []
        options = [str(x).strip() for x in options if str(x).strip()]
        if not piece or len(piece) > 200:
            raise HTTPException(422, 'Cada pieza necesita un nombre válido.')
        if not options:
            raise HTTPException(422, f'La pieza "{piece}" necesita puestos.')
        if len(set(options)) != len(options):
            raise HTTPException(422, f'La pieza "{piece}" tiene puestos repetidos.')
        out.append((index, piece, options))
    return out


def _owner_form(fid, user, db):
    form = db.get(AssignmentForm, fid)
    if not form:
        raise HTTPException(404, 'El formulario no existe.')
    owner_project(form.project_id, user, db)
    return form


def _form_out(form, include_token=False):
    closes = _aware(form.closes_at)
    closed = closes is not None and closes <= datetime.now(timezone.utc)
    result = {
        'id': form.id,
        'project_id': form.project_id,
        'title': form.title,
        'description': form.description,
        'closes_at': closes.isoformat() if closes else None,
        'closed': closed,
        'generated_at': _aware(form.generated_at).isoformat() if form.generated_at else None,
        'response_count': len(form.responses),
        'questions': [
            {'id': q.id, 'order_index': q.order_index,
             'piece_name': q.piece_name, 'options': q.options,
             'required': bool(q.required)}
            for q in sorted(form.questions, key=lambda x: (x.order_index, x.id))
        ],
    }
    if include_token:
        result['token'] = form._plain_token
    return result


@router.post('/projects/{pid}/forms')
def create_form(pid: int, payload: dict, db: Session = Depends(get_db),
                user: User = Depends(check_csrf)):
    owner_project(pid, user, db)
    title = str(payload.get('title') or '').strip()
    if not title or len(title) > 200:
        raise HTTPException(422, 'El formulario necesita un título válido.')
    form = AssignmentForm(project_id=pid, title=title,
                          description=(str(payload.get('description') or '').strip() or None),
                          token_hash=token_fingerprint(new_token()),
                          closes_at=_close_at(payload.get('closes_at')))
    token = new_token()
    form.token_hash = token_fingerprint(token)
    form._plain_token = token
    db.add(form)
    db.flush()
    for index, piece, options in _questions(payload):
        db.add(AssignmentQuestion(form_id=form.id, order_index=index,
                                   piece_name=piece, options=options, required=True))
    db.commit()
    db.refresh(form)
    form._plain_token = token
    return _form_out(form, include_token=True)


@router.get('/projects/{pid}/forms')
def list_forms(pid: int, db: Session = Depends(get_db),
               user: User = Depends(require_user)):
    owner_project(pid, user, db)
    return [_form_out(x) for x in db.query(AssignmentForm)
            .filter(AssignmentForm.project_id == pid)
            .order_by(AssignmentForm.created_at.desc()).all()]


@router.get('/forms/{fid}')
def get_form(fid: int, db: Session = Depends(get_db),
             user: User = Depends(require_user)):
    return _form_out(_owner_form(fid, user, db))


@router.patch('/forms/{fid}')
def update_form(fid: int, payload: dict, db: Session = Depends(get_db),
                user: User = Depends(check_csrf)):
    form = _owner_form(fid, user, db)
    if 'title' in payload:
        title = str(payload.get('title') or '').strip()
        if not title or len(title) > 200:
            raise HTTPException(422, 'El formulario necesita un título válido.')
        form.title = title
    if 'description' in payload:
        form.description = str(payload.get('description') or '').strip() or None
    if 'closes_at' in payload:
        form.closes_at = _close_at(payload.get('closes_at'))
    if 'questions' in payload:
        if form.generated_at:
            raise HTTPException(409, 'El formulario ya generó canciones y no se puede editar.')
        for q in list(form.questions):
            db.delete(q)
        for index, piece, options in _questions(payload):
            db.add(AssignmentQuestion(form_id=form.id, order_index=index,
                                       piece_name=piece, options=options, required=True))
    db.commit()
    db.refresh(form)
    return _form_out(form)


@router.post('/forms/{fid}/close')
def close_form(fid: int, db: Session = Depends(get_db),
               user: User = Depends(check_csrf)):
    form = _owner_form(fid, user, db)
    form.closes_at = datetime.now(timezone.utc)
    db.commit()
    return _form_out(form)


@router.get('/forms/{fid}/responses')
def list_responses(fid: int, db: Session = Depends(get_db),
                   user: User = Depends(require_user)):
    form = _owner_form(fid, user, db)
    return [{'id': r.id, 'respondent_name': r.respondent_name,
             'answers': r.answers, 'submitted_at': _aware(r.submitted_at).isoformat()}
            for r in sorted(form.responses, key=lambda x: x.id)]


@router.post('/forms/{fid}/generate-songs')
def generate_songs(fid: int, db: Session = Depends(get_db),
                   user: User = Depends(check_csrf)):
    form = _owner_form(fid, user, db)
    if form.generated_at:
        raise HTTPException(409, 'Este formulario ya generó las canciones.')
    if not form.responses:
        raise HTTPException(422, 'Aún no hay respuestas para generar canciones.')
    project = db.get(Project, form.project_id)
    existing_people = {(p.name.strip().lower(), p.project_id): p
                       for p in db.query(Person).all()}
    positions = {p.name.strip().lower(): p for p in db.query(Position).all()}
    songs = []
    for q in sorted(form.questions, key=lambda x: (x.order_index, x.id)):
        song = Song(project_id=project.id, name=q.piece_name,
                    order_index=len(project.songs) + len(songs))
        db.add(song)
        db.flush()
        for response in form.responses:
            raw_answers = (response.answers or {}).get(str(q.id))
            answers = raw_answers if isinstance(raw_answers, list) else ([raw_answers] if raw_answers else [])
            if not answers:
                continue
            name = response.respondent_name.strip()
            key = (name.lower(), project.id)
            person = existing_people.get(key)
            if not person:
                person = Person(name=name, project_id=project.id)
                db.add(person)
                db.flush()
                existing_people[key] = person
            for answer in answers:
                pos = positions.get(str(answer).strip().lower())
                if not pos:
                    pos = Position(name=str(answer).strip())
                    db.add(pos)
                    db.flush()
                    positions[pos.name.strip().lower()] = pos
                db.add(SongAssignment(song_id=song.id, person_id=person.id,
                                      position_id=pos.id, mark='FORM'))
        songs.append(song)
    form.generated_at = datetime.now(timezone.utc)
    db.commit()
    return {'generated': True, 'songs': [{'id': s.id, 'name': s.name} for s in songs]}


@router.get('/public/forms/{token}')
def public_form(token: str, db: Session = Depends(get_db)):
    form = db.query(AssignmentForm).filter(
        AssignmentForm.token_hash == token_fingerprint(token)).first()
    if not form:
        raise HTTPException(404, 'Formulario no encontrado.')
    return {'title': form.title, 'description': form.description,
            'closed': bool(_aware(form.closes_at) and
                           _aware(form.closes_at) <= datetime.now(timezone.utc)),
            'closes_at': _aware(form.closes_at).isoformat() if form.closes_at else None,
            'questions': [{'id': q.id, 'piece_name': q.piece_name,
                           'options': q.options, 'required': bool(q.required)}
                          for q in sorted(form.questions, key=lambda x: (x.order_index, x.id))]}


@router.post('/public/forms/{token}/responses')
def submit_public_form(token: str, payload: dict, db: Session = Depends(get_db)):
    form = db.query(AssignmentForm).filter(
        AssignmentForm.token_hash == token_fingerprint(token)).first()
    if not form:
        raise HTTPException(404, 'Formulario no encontrado.')
    if form.closes_at and _aware(form.closes_at) <= datetime.now(timezone.utc):
        raise HTTPException(410, 'Este formulario ya está cerrado.')
    name = str(payload.get('respondent_name') or '').strip()
    answers = payload.get('answers') or {}
    if not name or len(name) > 200:
        raise HTTPException(422, 'Escribe tu nombre.')
    if not isinstance(answers, dict):
        raise HTTPException(422, 'Las respuestas no son válidas.')
    allowed = {str(q.id): set(q.options) for q in form.questions}
    clean = {}
    for q in form.questions:
        raw = answers.get(str(q.id))
        values = raw if isinstance(raw, list) else ([raw] if raw else [])
        values = list(dict.fromkeys(str(x).strip() for x in values if str(x).strip()))
        if q.required and not values:
            raise HTTPException(422, f'Responde la pieza "{q.piece_name}".')
        if any(value not in allowed[str(q.id)] for value in values):
            raise HTTPException(422, 'Una respuesta no pertenece a las opciones del formulario.')
        if values:
            clean[str(q.id)] = values
    db.add(AssignmentResponse(form_id=form.id, respondent_name=name, answers=clean))
    db.commit()
    return {'submitted': True}
