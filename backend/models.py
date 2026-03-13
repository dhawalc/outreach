from sqlalchemy import Column, Integer, String, Text, Boolean, Date, DateTime, ForeignKey, Numeric
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base


class Stage(Base):
    __tablename__ = "crm_stage"
    id = Column(Integer, primary_key=True)
    name = Column(String(70))
    default = Column(Boolean)
    index_number = Column(Integer)
    second_default = Column(Boolean)
    success_stage = Column(Boolean)
    conditional_success_stage = Column(Boolean)
    goods_shipped = Column(Boolean)
    department_id = Column(Integer)


class Lead(Base):
    __tablename__ = "crm_lead"
    id = Column(Integer, primary_key=True)
    creation_date = Column(DateTime)
    update_date = Column(DateTime)
    first_name = Column(String(100))
    middle_name = Column(String(100))
    last_name = Column(String(100))
    title = Column(String(100))
    sex = Column(String(1))
    email = Column(String(200))
    secondary_email = Column(String(254))
    phone = Column(String(100))
    other_phone = Column(String(100))
    mobile = Column(String(100))
    city_name = Column(String(50))
    disqualified = Column(Boolean)
    address = Column(Text)
    description = Column(Text)
    company_name = Column(String(200))
    website = Column(String(200))
    company_phone = Column(String(20))
    company_address = Column(Text)
    company_email = Column(String(254))
    company_id = Column(Integer, ForeignKey("crm_company.id"))
    country_id = Column(Integer)
    token = Column(String(11))
    district = Column(String(100))
    region = Column(String(100))
    massmail = Column(Boolean)
    department_id = Column(Integer)

    company = relationship("Company", back_populates="leads", lazy="selectin")
    deals = relationship("Deal", back_populates="lead", lazy="selectin")
    activities = relationship("Activity", back_populates="lead", lazy="selectin")


class Company(Base):
    __tablename__ = "crm_company"
    id = Column(Integer, primary_key=True)
    creation_date = Column(DateTime)
    update_date = Column(DateTime)
    full_name = Column(String(200))
    alternative_names = Column(String(100))
    website = Column(String(200))
    active = Column(Boolean)
    phone = Column(String(100))
    city_name = Column(String(100))
    address = Column(Text)
    email = Column(String(200))
    description = Column(Text)
    country_id = Column(Integer)
    disqualified = Column(Boolean)
    district = Column(String(100))
    region = Column(String(100))

    leads = relationship("Lead", back_populates="company", lazy="selectin")


class Deal(Base):
    __tablename__ = "crm_deal"
    id = Column(Integer, primary_key=True)
    creation_date = Column(DateTime)
    update_date = Column(DateTime)
    name = Column(String(250))
    next_step = Column(String(250))
    next_step_date = Column(Date)
    description = Column(Text)
    amount = Column(Numeric)
    probability = Column(Integer)
    ticket = Column(String(16))
    relevant = Column(Boolean)
    active = Column(Boolean)
    important = Column(Boolean)
    is_new = Column(Boolean)
    remind_me = Column(Boolean)
    workflow = Column(Text)
    stages_dates = Column(Text)
    stage_id = Column(Integer, ForeignKey("crm_stage.id"))
    lead_id = Column(Integer, ForeignKey("crm_lead.id"))
    company_id = Column(Integer, ForeignKey("crm_company.id"))

    stage = relationship("Stage", lazy="selectin")
    lead = relationship("Lead", back_populates="deals", lazy="selectin")


class Activity(Base):
    __tablename__ = "crm_activity"
    id = Column(Integer, primary_key=True, autoincrement=True)
    lead_id = Column(Integer, ForeignKey("crm_lead.id"), nullable=False, index=True)
    type = Column(String(50), nullable=False)  # "note", "call", "email", "meeting"
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    lead = relationship("Lead", back_populates="activities")
