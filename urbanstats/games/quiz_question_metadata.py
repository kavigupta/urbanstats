from dataclasses import dataclass


@dataclass(frozen=True)
class QuizQuestionCollection:
    name: str
    weight_entire_collection: float = 1.0
    difficulty_multiplier: float = 1.0
    restrict_dlat_over_dlon: float | None = None


@dataclass(frozen=True)
class QuizQuestionName:
    # Questions asking which region has the higher value and which has the lower, each in the name format
    # Juxtastat uses, e.g. "higher X" or "!FULL Which ...?"
    higher: str
    lower: str

    def __add__(self, suffix: str) -> "QuizQuestionName":
        # Appends to both, as a tooltip would be
        return QuizQuestionName(self.higher + suffix, self.lower + suffix)

    @classmethod
    def from_higher(cls, higher: str) -> "QuizQuestionName":
        for word, opposite in (("higher ", "lower "), ("lower ", "higher ")):
            if higher.startswith(word):
                return cls(higher, opposite + higher[len(word) :])
        raise ValueError(f"Give the lower form of {higher!r} explicitly")


@dataclass(frozen=True)
class QuizQuestionDescriptor:
    # A plain string is the higher form, and must start with "higher " or "lower "
    name: QuizQuestionName | str
    collection: QuizQuestionCollection
    difficulty_multiplier_val: float | None = None
    exclude_geography_types: tuple[str, ...] = ()
    # How often to ask this, relative to the other statistics in its collection
    weight: float = 1.0

    def __post_init__(self):
        if isinstance(self.name, str):
            object.__setattr__(self, "name", QuizQuestionName.from_higher(self.name))

    @classmethod
    def several(
        cls, collection, key_to_name, difficulty_multipliers=None, *, weight=1.0
    ):
        if difficulty_multipliers is None:
            difficulty_multipliers = {}
        return {
            key: cls(
                name, collection, difficulty_multipliers.get(key, None), weight=weight
            )
            for key, name in key_to_name.items()
        }

    def difficulty_multiplier(self):
        return (
            self.difficulty_multiplier_val
            if self.difficulty_multiplier_val is not None
            else self.collection.difficulty_multiplier
        )


@dataclass(frozen=True)
class QuizQuestionSkip:
    @classmethod
    def several(cls, *keys):
        return {key: cls() for key in keys}


POPULATION = QuizQuestionCollection("Population", 2, difficulty_multiplier=0.25)
POPULATION_OR_DENSITY_CHANGE = QuizQuestionCollection(
    "Population Change", difficulty_multiplier=1.5
)
POPULATION_DENSITY = QuizQuestionCollection(
    "Population Density", 2, difficulty_multiplier=0.25
)
HEALTH_CDC = QuizQuestionCollection("Health CDC", difficulty_multiplier=1.5)
HEALTH_IHME = QuizQuestionCollection(
    "Health IHME", difficulty_multiplier=1.5, weight_entire_collection=2
)
INCOME = QuizQuestionCollection("Income", difficulty_multiplier=0.6)
# Each country has its own version of every income question, in its own currency, so the versions
# share one question's weight, split by population
INCOME_WEIGHT_BY_COUNTRY = {"USA": 0.83, "Canada": 0.10, "Australia": 0.07}
INCOME_MEDIAN = QuizQuestionCollection("Income Median", difficulty_multiplier=0.6)
POVERTY = QuizQuestionCollection("Poverty", difficulty_multiplier=0.6)
EDUCATION_LEVEL = QuizQuestionCollection("Education Level", difficulty_multiplier=0.5)
EDUCATION_FIELD = QuizQuestionCollection("Education Field", difficulty_multiplier=0.5)
RACE = QuizQuestionCollection("Race", difficulty_multiplier=0.75)
HOUSING = QuizQuestionCollection("Housing", difficulty_multiplier=1.5)
ELEVATION = QuizQuestionCollection("Elevation")
FEATURE_DIST = QuizQuestionCollection("Feature Distance", difficulty_multiplier=1.5)
GENERATION = QuizQuestionCollection("Generation", 0.5, difficulty_multiplier=2)
HEATING = QuizQuestionCollection("Heating", 0.5, difficulty_multiplier=1.5)
RENT = QuizQuestionCollection("Rent", difficulty_multiplier=1.5)
RENT_BURDEN = QuizQuestionCollection("Rent Burden", difficulty_multiplier=1.5)
HOUSING_YEAR = QuizQuestionCollection("Housing Year", difficulty_multiplier=1.5)
MARRIAGE = QuizQuestionCollection("Marriage", difficulty_multiplier=0.5)
INDUSTRY = QuizQuestionCollection("Industry", 0.25, difficulty_multiplier=2)
OCCUPATION = QuizQuestionCollection("Occupation", 0.25, difficulty_multiplier=2)
HEALTH_INSURANCE = QuizQuestionCollection("Health Insurance", difficulty_multiplier=2)
INTERNET = QuizQuestionCollection("Internet", difficulty_multiplier=2)
NATIONAL_ORIGIN = QuizQuestionCollection("National Origin", difficulty_multiplier=1.5)
LANGUAGE = QuizQuestionCollection("Language", difficulty_multiplier=1.5)
SEGREGATION = QuizQuestionCollection("Segregation", difficulty_multiplier=1.5)
SORS = QuizQuestionCollection(
    "Sexual Orientation and Relationship Status", difficulty_multiplier=0.5
)
TRAFFIC_ACCIDENTS = QuizQuestionCollection("Traffic Accidents", difficulty_multiplier=3)
COMMUTE_TIME = QuizQuestionCollection(
    "Commute Time", difficulty_multiplier=3, weight_entire_collection=2
)
COMMUTE_MODE = QuizQuestionCollection("Commute Mode", difficulty_multiplier=3)
VEHICLE_OWNERSHIP = QuizQuestionCollection("Vehicle Ownership", difficulty_multiplier=3)
ELECTION = QuizQuestionCollection("Election", difficulty_multiplier=3)
WEATHER = QuizQuestionCollection(
    "Weather", difficulty_multiplier=0.3, restrict_dlat_over_dlon=0.2
)
POLLUTION = QuizQuestionCollection("Pollution", 0.5)
