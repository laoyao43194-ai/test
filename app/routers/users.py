from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from ..database import get_db
from ..models import User, ReputationRecord
from ..schemas import UserCreate, UserOut, UserWithReputation

router = APIRouter(prefix="/users", tags=["Users"])


def _init_reputation(db: Session, user_id: int):
    rep = ReputationRecord(user_id=user_id)
    db.add(rep)
    db.commit()


@router.post("/", response_model=UserOut, status_code=201)
def create_user(payload: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.username == payload.username).first():
        raise HTTPException(status_code=409, detail="Username already taken")
    user = User(**payload.model_dump())
    db.add(user)
    db.commit()
    db.refresh(user)
    _init_reputation(db, user.id)
    return user


@router.get("/", response_model=List[UserOut])
def list_users(role: str = None, db: Session = Depends(get_db)):
    q = db.query(User)
    if role:
        q = q.filter(User.role == role)
    return q.all()


@router.get("/{user_id}", response_model=UserWithReputation)
def get_user(user_id: int, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user
