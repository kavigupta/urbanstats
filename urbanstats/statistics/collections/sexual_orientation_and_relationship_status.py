from dataclasses import dataclass

from urbanstats.acs.load import ACSDataEntity
from urbanstats.games.quiz_question_metadata import (
    SORS,
    QuizQuestionDescriptor,
    QuizQuestionSkip,
)
from urbanstats.statistics.national_census import ACSCounts, NationalCensusStatistics


@dataclass(frozen=True)
class USRelationshipCounts(ACSCounts):
    def compute(self, shapefile):
        counts = super().compute(shapefile)
        counts["household_type_by_relationship_partner"] = (
            counts["household_type_by_relationship_straight"]
            + counts["household_type_by_relationship_gay"]
        )
        return counts


class SexualOrientationRelationshipStatusStatistics(NationalCensusStatistics):
    version = 2

    def name_for_each_statistic(self):
        return {
            "sors_unpartnered_householder": "Not Cohabiting With Partner %",
            "sors_cohabiting_partnered": "Cohabiting With Partner %",
            "sors_cohabiting_partnered_gay": "Cohabiting With Partner (Gay) %",
            "sors_cohabiting_partnered_straight": "Cohabiting With Partner (Straight) %",
            "sors_child": "Living With Parents %",
            "sors_other": "Other Living Situation %",
        }

    def unit_for_each_statistic(self):
        return self.same_for_each_name("percentage")

    def varname_for_each_statistic(self):
        return {
            "sors_unpartnered_householder": "single_householder",
            "sors_cohabiting_partnered": "cohabiting",
            "sors_cohabiting_partnered_gay": "cohabiting_gay",
            "sors_cohabiting_partnered_straight": "cohabiting_straight",
            "sors_child": "living_with_parents",
            "sors_other": "other_living_situation",
        }

    def explanation_page_for_each_statistic(self):
        return self.same_for_each_name("sors")

    def quiz_question_descriptors(self):
        return {
            **QuizQuestionDescriptor.several(
                SORS,
                {
                    "sors_cohabiting_partnered_gay": "higher % of people who are gay and cohabiting with a partner/spouse",
                },
            ),
            **QuizQuestionSkip.several(
                "sors_unpartnered_householder",
                "sors_cohabiting_partnered",
                "sors_cohabiting_partnered_straight",
                "sors_child",
                "sors_other",
            ),
        }

    def country_inputs(self):
        return {
            "USA": USRelationshipCounts(
                self.acs_entity_dict()["household_type_by_relationship"]
            )
        }

    def mutate_counts(self, counts):
        householder = counts.household_type_by_relationship_householder
        partner = counts.household_type_by_relationship_partner
        total = (
            counts.household_type_by_relationship_other
            + counts.household_type_by_relationship_child
            + householder
            + partner
        )
        counts["sors_unpartnered_householder"] = (householder - partner) / total
        counts["sors_cohabiting_partnered"] = partner * 2 / total
        for coupled in ["straight", "gay"]:
            counts[f"sors_cohabiting_partnered_{coupled}"] = (
                counts[f"household_type_by_relationship_{coupled}"] * 2 / total
            )
        counts["sors_child"] = counts.household_type_by_relationship_child / total
        counts["sors_other"] = counts.household_type_by_relationship_other / total

    def acs_entity_dict(self):
        return {
            "household_type_by_relationship": ACSDataEntity(
                "HOUSEHOLD TYPE (INCLUDING LIVING ALONE) BY RELATIONSHIP",
                "population",
                "block group",
                {
                    None: [
                        # too high level
                        "Estimate!!Total:",
                        "Estimate!!Total:!!In households:",
                        # too low level
                        "Estimate!!Total:!!In households:!!Child:!!Adopted child",
                        "Estimate!!Total:!!In households:!!Child:!!Biological child",
                        "Estimate!!Total:!!In households:!!Child:!!Stepchild",
                        "Estimate!!Total:!!In households:!!Householder:!!Female:",
                        "Estimate!!Total:!!In households:!!Householder:!!Female:!!Living alone",
                        "Estimate!!Total:!!In households:!!Householder:!!Female:!!Not living alone",
                        "Estimate!!Total:!!In households:!!Householder:!!Male:",
                        "Estimate!!Total:!!In households:!!Householder:!!Male:!!Living alone",
                        "Estimate!!Total:!!In households:!!Householder:!!Male:!!Not living alone",
                    ],
                    "household_type_by_relationship_other": [
                        "Estimate!!Total:!!In group quarters",
                        "Estimate!!Total:!!In households:!!Brother or sister",
                        "Estimate!!Total:!!In households:!!Other nonrelatives",
                        "Estimate!!Total:!!In households:!!Other relatives",
                        "Estimate!!Total:!!In households:!!Parent",
                        "Estimate!!Total:!!In households:!!Parent-in-law",
                    ],
                    "household_type_by_relationship_child": [
                        "Estimate!!Total:!!In households:!!Child:",
                        "Estimate!!Total:!!In households:!!Foster child",
                        "Estimate!!Total:!!In households:!!Grandchild",
                        "Estimate!!Total:!!In households:!!Son-in-law or daughter-in-law",
                    ],
                    "household_type_by_relationship_householder": [
                        "Estimate!!Total:!!In households:!!Householder:",
                    ],
                    "household_type_by_relationship_straight": [
                        "Estimate!!Total:!!In households:!!Opposite-sex spouse",
                        "Estimate!!Total:!!In households:!!Opposite-sex unmarried partner",
                    ],
                    "household_type_by_relationship_gay": [
                        "Estimate!!Total:!!In households:!!Same-sex spouse",
                        "Estimate!!Total:!!In households:!!Same-sex unmarried partner",
                    ],
                },
            ),
        }
