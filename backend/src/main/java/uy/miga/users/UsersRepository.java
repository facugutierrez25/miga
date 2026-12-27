package uy.miga.users;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

interface UsersRepository extends JpaRepository<User, Long> {
    boolean existsByEmail(String email);
    boolean existsByIdAndEmail(Long id, String email);
    Optional<User> findByEmail(String email);
    boolean existsByIdAndEmailAndAuthEpoch(Long id, String email, long authEpoch);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select u from User u where u.email = :email")
    Optional<User> findByEmailForUpdate(@org.springframework.data.repository.query.Param("email") String email);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);
}
