package uy.miga.professionals;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@ConditionalOnProperty(prefix = "app.professionals", name = {"enabled", "accreditation-enabled"}, havingValue = "true")
class ProfessionalDemoService {
    static final String GROUP = "Proteínas|Cereales|Frutas|Lácteos|Grasas|Verduras";
    record Portion(@NotBlank @Pattern(regexp=GROUP) String group,
                   @NotNull @DecimalMin("0") @DecimalMax("12") @Digits(integer=2,fraction=1) BigDecimal portions) {}
    record Meal(@NotBlank @Size(max=60) String name, @NotBlank @Pattern(regexp="(?:[01][0-9]|2[0-3]):[0-5][0-9]") String time,
                @NotNull @Size(min=1,max=6) List<@NotNull @Valid Portion> portions) {}
    record Item(@NotBlank @Size(max=80) String food, @NotNull @DecimalMin("0") @DecimalMax("10000") @Digits(integer=5,fraction=2) BigDecimal quantity,
                @NotBlank @Size(max=16) String unit, @NotBlank @Pattern(regexp=GROUP) String group,
                @NotNull @DecimalMin("0") @DecimalMax("12") @Digits(integer=2,fraction=1) BigDecimal portions) {}
    record Record(@NotNull @Min(0) @Max(6) Integer dayAgo,@NotNull @Min(0) @Max(7) Integer mealIndex,
                  @NotBlank @Size(max=400) String note,@NotNull @Size(max=12) List<@NotNull @Valid Item> items) {}
    record Person(@NotBlank @Size(max=80) String name,@NotNull @Size(min=1,max=8) List<@NotNull @Valid Meal> meals,
                  @NotNull @Size(max=56) List<@NotNull @Valid Record> records) {}
    record Metrics(@NotNull @Min(0) @Max(1000000) Integer accounts, @NotNull @Min(0) @Max(1000000) Integer verified,
                   @NotNull @Min(0) @Max(1000000) Integer professionals, @NotNull @Min(0) @Max(1000000) Integer linked,
                   @NotNull @Size(min=4,max=4) List<@NotNull @Min(0) @Max(1000000) Integer> weekly) {}
    record Data(@NotNull @Size(min=1,max=5) List<@NotNull @Valid Person> people, @NotNull @Valid Metrics metrics) {}
    record Save(@NotNull @PositiveOrZero Long revision,@NotNull @Valid Data data) {}
    record Document(long revision, Data data) {}
    private final JdbcTemplate jdbc;
    private final ProfessionalAccreditationService accreditation;
    private final ObjectMapper json;
    ProfessionalDemoService(JdbcTemplate jdbc, ProfessionalAccreditationService accreditation,ObjectMapper json) {
        this.jdbc=jdbc;this.accreditation=accreditation;this.json=json;
    }
    // Únicamente la cuenta interna ya configurada o el administrador efectivo.
    // No se consulta ningún plan, comida, registro o métrica real.
    private void require(String email) {
        var own=accreditation.own(email);
        if(own.status()!=ProfessionalAccreditationService.Status.ADMIN && !own.internalPreview())
            throw ProfessionalAccreditationService.unavailable();
    }
    @Transactional
    Document read(String email) {
        require(email);
        return jdbc.queryForObject("select revision,payload::text from professional_demo_workspace where id=1",
            (rs,n)->new Document(rs.getLong(1),rs.getString(2)==null?null:json.readValue(rs.getString(2),Data.class)));
    }
    @Transactional
    Document save(String email, Save request) {
        require(email);
        validate(request.data());
        String payload=json.writeValueAsString(request.data());
        if(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>120000) throw invalid();
        if(jdbc.update("update professional_demo_workspace set payload=cast(? as jsonb),revision=revision+1 where id=1 and revision=?",
            payload, request.revision())!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return new Document(request.revision()+1,request.data());
    }
    static void validate(Data data) {
        var metrics=data.metrics();
        if(metrics.verified()>metrics.accounts() || metrics.professionals()>metrics.verified()
            || metrics.linked()>metrics.accounts() || metrics.weekly().stream().mapToLong(Integer::longValue).sum()>metrics.accounts()) throw invalid();
        Set<String> names=new HashSet<>();
        for(var person:data.people()) {
            if(!names.add(person.name().strip().toLowerCase(Locale.ROOT))) throw invalid();
            Set<String> mealNames=new HashSet<>();
            for(var meal:person.meals()) {
                if(!mealNames.add(meal.name().strip().toLowerCase(Locale.ROOT))) throw invalid();
                if(meal.portions().stream().map(Portion::group).distinct().count()!=meal.portions().size()
                    || meal.portions().stream().map(Portion::portions).reduce(BigDecimal.ZERO,BigDecimal::add).compareTo(BigDecimal.valueOf(12))>0) throw invalid();
            }
            Set<String> keys=new HashSet<>();
            for(var record:person.records()) {
                if(record.mealIndex()>=person.meals().size() || !keys.add(record.dayAgo()+":"+record.mealIndex())) throw invalid();
            }
        }
    }
    private static ResponseStatusException invalid(){return new ResponseStatusException(HttpStatus.BAD_REQUEST);}
}
